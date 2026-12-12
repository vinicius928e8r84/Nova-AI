#import "Ponte.h"

NSRecursiveLock *g_lock;
NSMutableDictionary<NSValue *, id> *g_contexts;
NSMutableSet<NSValue *> *g_redirectedGraphs;
NSMutableSet<NSString *> *g_graphClasses;
NSMutableSet<NSString *> *g_observedAppIDs;
dispatch_queue_t g_controlQueue;
static dispatch_source_t g_statusTimer;
static dispatch_source_t g_audioTimer;
BOOL g_hooksReady;
static BOOL g_hookAttempted;
NSMutableArray<NSData *> *g_audioPackets;
NSMutableArray *g_photoRoute;

struct AssinaturaDaPonte {
    const char *classe;
    const char *seletor;
    const char *assinatura;
};

struct GanchoDaPonte {
    struct AssinaturaDaPonte alvo;
    IMP substituto;
    IMP *original;
    BOOL essencial;
};

static const struct AssinaturaDaPonte requisitosDoSistema[] = {
    {"BWGraph", "applicationID", "@16@0:8"},
    {"BWNode", "graph", "@16@0:8"},
    {"BWNodeOutput", "node", "@16@0:8"},
    {"BWMultiStreamCameraSourceNode", "videoCaptureOutput", "@16@0:8"},
    {"BWMultiStreamCameraSourceNode", "stillImageOutput", "@16@0:8"},
    {"BWMultiStreamCameraSourceNode", "detectedObjectsOutput", "@16@0:8"},
    {"BWDeferredProcessingSourceNode", "initWithPortTypes:attributes:colorSpaceProperties:", "@36@0:8@16@24i32"},
    {"BWDeferredProcessingSourceNode", "outputForPortType:", "@24@0:8@16"},
    {"BWDeferredProcessingSourceNode", "processBuffer:", "v24@0:8^{opaqueCMSampleBuffer=}16"},
    {"BWMetadataSourceNode", "initWithFormatDescription:clock:", "@32@0:8^{opaqueCMFormatDescription=}16^{OpaqueCMClock=}24"},
    {"BWMetadataSourceNode", "output", "@16@0:8"},
};

static const struct AssinaturaDaPonte sequenciaDoEmitStill = {
    "BWNodeOutput", "emitStillImageReferenceFrameBracketedCaptureSequenceNumberMessageWithSequenceNumber:", "v28@0:8q16"
};

static const struct GanchoDaPonte ganchosDaPonte[] = {
    {{"BWQuickTimeMovieFileSinkNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24"}, (IMP)bridgeMovieSinkRender, (IMP *)&g_originalMovieSinkRender, NO},
    {{"BWRemoteQueueSinkNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24"}, (IMP)bridgeQueueSinkRender, (IMP *)&g_originalQueueSinkRender, NO},
    {{"BWFigVideoCaptureDevice", "prepareToCaptureStillImageNow:", "v24@0:8@?16"}, (IMP)bridgeDevicePrepare, (IMP *)&g_originalDevicePrepare, NO},
    {{"BWFigVideoCaptureStream", "prepareForStillImageCaptureFromFirmwareWithStillImageSettings:", "v24@0:8@16"}, (IMP)bridgeStreamPrepareStill, (IMP *)&g_originalStreamPrepareStill, NO},
    {{"BWStillImageTimeMachineFrameCoordinatorNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24"}, (IMP)bridgeTimeMachineRender, (IMP *)&g_originalTimeMachineRender, NO},
    {{"BWStillImageTimeMachineFrameCoordinatorNode", "_handleSampleBuffer:", "v24@0:8^{opaqueCMSampleBuffer=}16"}, (IMP)bridgeTimeMachineHandle, (IMP *)&g_originalTimeMachineHandle, NO},
    {{"BWStillImageTimeMachineFrameCoordinatorNode", "_isCaptureComplete", "B16@0:8"}, (IMP)bridgeTimeMachineComplete, (IMP *)&g_originalTimeMachineComplete, NO},
    {{"BWNodeOutput", "emitSampleBuffer:", "v24@0:8^{opaqueCMSampleBuffer=}16"}, (IMP)bridgeOutputEmit, (IMP *)&g_originalOutputEmit, NO},
    {{"BWStillImageCoordinatorNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24"}, (IMP)bridgeCoordinatorRender, (IMP *)&g_originalCoordinatorRender, NO},
    {{"BWGNRNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24"}, (IMP)bridgeGNRRender, (IMP *)&g_originalGNRRender, NO},
    {{"BWVideoCompressorNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24"}, (IMP)bridgeCompressorRender, (IMP *)&g_originalCompressorRender, NO},
    {{"BWBackPressureNode", "setInitialSemaphoreValue:", "v20@0:8i16"}, (IMP)bridgeInitialSemaphore, (IMP *)&g_originalInitialSemaphore, NO},
    {{"BWGraph", "connectOutput:toInput:pipelineStage:", "B40@0:8@16@24@32"}, (IMP)redirectedConnect, (IMP *)&g_originalConnect, YES},
    {{"BWMultiStreamCameraSourceNode", "start:", "B24@0:8^@16"}, (IMP)suppressedPhysicalStart, (IMP *)&g_originalPhysicalStart, YES},
    {{"BWMultiStreamCameraSourceNode", "stop:", "B24@0:8^@16"}, (IMP)suppressedPhysicalStop, (IMP *)&g_originalPhysicalStop, YES},
    {{"BWMultiStreamCameraSourceNode", "allocateOrReuseBufferPoolsFromSourceNode:", "i24@0:8@16"}, (IMP)suppressedPhysicalPools, (IMP *)&g_originalPhysicalPools, YES},
    {{"BWMultiStreamCameraSourceNode", "clock", "@16@0:8"}, (IMP)physicalClockOverride, (IMP *)&g_originalPhysicalClock, NO},
    {{"BWGraph", "start:", "B24@0:8^@16"}, (IMP)bridgeGraphStart, (IMP *)&g_originalGraphStart, YES},
    {{"BWGraph", "stop:", "B24@0:8^@16"}, (IMP)bridgeGraphStop, (IMP *)&g_originalGraphStop, YES},
    {{"BWGraph", "commitConfigurationWithID:error:", "B32@0:8q16^@24"}, (IMP)bridgeGraphCommit, (IMP *)&g_originalGraphCommit, YES},
    {{"BWGraph", "startDeferredSourceNodesIfNeeded", "v16@0:8"}, (IMP)bridgeDeferredStartHook, (IMP *)&g_originalDeferredStart, NO},
    {{"BWGraph", "startDeferredNodePrepareIfNeededWithCompletionHandler:", "v24@0:8@?16"}, (IMP)bridgeDeferredPrepareHook, (IMP *)&g_originalDeferredPrepare, NO},
    {{"BWFigVideoCaptureDevice", "setTorchLevel:", "v20@0:8f16"}, (IMP)bridgeSetTorchLevel, (IMP *)&g_originalSetTorchLevel, NO},
    {{"BWFigVideoCaptureDevice", "setMaxTorchLevel:", "v20@0:8f16"}, (IMP)bridgeSetMaxTorchLevel, (IMP *)&g_originalSetMaxTorchLevel, NO},
    {{"BWFigVideoCaptureDevice", "setAutomaticallyAdjustsTorch:", "v20@0:8B16"}, (IMP)bridgeSetAutoTorch, (IMP *)&g_originalSetAutoTorch, NO},
    {{"BWFigVideoCaptureDevice", "setStillImageSceneMonitoringFlashMode:hdrMode:qualityPrioritization:digitalFlashMode:", "v32@0:8i16i20i24i28"}, (IMP)bridgeSetFlashMode, (IMP *)&g_originalSetFlashMode, NO},
    {{"BWFigVideoCaptureDevice", "setAutoFlashEnabled:error:", "B32@0:8B16^@24"}, (IMP)bridgeSetAutoFlash, (IMP *)&g_originalSetAutoFlash, NO},
    {{"BWFigVideoCaptureDevice", "setExposureTargetBias:requestID:", "v24@0:8f16i20"}, (IMP)bridgeSetExposureBias, (IMP *)&g_originalSetExposureBias, NO},
    {{"BWFigVideoCaptureDevice", "setFocusModeManualWithLensPosition:requestID:", "v24@0:8f16i20"}, (IMP)bridgeSetFocusManual, (IMP *)&g_originalSetFocusManual, NO},
    {{"BWFigVideoCaptureDevice", "setExposureModeAutoWithRect:", "v48@0:8{CGRect={CGPoint=dd}{CGSize=dd}}16"}, (IMP)bridgeSetExposureRect, (IMP *)&g_originalSetExposureRect, NO},
};

static const size_t kTotalDeGanchos = sizeof(ganchosDaPonte) / sizeof(ganchosDaPonte[0]);
static const size_t kPrimeiroGanchoDoGrafo = 17;

static BOOL assinaturaPresente(const struct AssinaturaDaPonte *alvo) {
    return hasABI(objc_getClass(alvo->classe), alvo->seletor, alvo->assinatura);
}

static BOOL requisitosDoSistemaPresentes(void) {
    for (size_t i = 0; i < sizeof(requisitosDoSistema) / sizeof(requisitosDoSistema[0]); i++) {
        if (!assinaturaPresente(&requisitosDoSistema[i])) return NO;
    }
    return YES;
}

static BOOL ganchosEssenciaisPresentes(void) {
    for (size_t i = 0; i < kTotalDeGanchos; i++) {
        if (ganchosDaPonte[i].essencial && !assinaturaPresente(&ganchosDaPonte[i].alvo)) return NO;
    }
    return YES;
}

static BOOL ganchosEssenciaisInstalados(void) {
    for (size_t i = 0; i < kTotalDeGanchos; i++) {
        if (ganchosDaPonte[i].essencial && !*ganchosDaPonte[i].original) return NO;
    }
    return YES;
}

static void instalarGancho(const struct GanchoDaPonte *gancho) {
    if (!assinaturaPresente(&gancho->alvo)) return;
    MSHookMessageEx(objc_getClass(gancho->alvo.classe), sel_registerName(gancho->alvo.seletor),
        gancho->substituto, gancho->original);
}

static void instalarGanchos(size_t primeiro, size_t fim) {
    for (size_t i = primeiro; i < fim; i++) instalarGancho(&ganchosDaPonte[i]);
}

static void guardarSequenciaOriginalDoEmitStill(void) {
    if (!assinaturaPresente(&sequenciaDoEmitStill)) return;
    g_originalPhysicalEmitSequence = (void (*)(id, SEL, long long))class_getMethodImplementation(
        objc_getClass(sequenciaDoEmitStill.classe), sel_registerName(sequenciaDoEmitStill.seletor));
}

static void installHooks(void) {
    if (g_hookAttempted) return;
    g_physicalClass = objc_getClass("BWMultiStreamCameraSourceNode");
    if (!requisitosDoSistemaPresentes() || !ganchosEssenciaisPresentes()) return;
    g_hookAttempted = YES;
    instalarGanchos(0, kPrimeiroGanchoDoGrafo);
    guardarSequenciaOriginalDoEmitStill();
    instalarGanchos(kPrimeiroGanchoDoGrafo, kTotalDeGanchos);
    g_hooksReady = ganchosEssenciaisInstalados();
}

__attribute__((constructor)) static void iniciarPonte(void) {
    @autoreleasepool {
        if (![[NSProcessInfo processInfo].processName isEqualToString:@"mediaserverd"]) return;
        g_lock = [NSRecursiveLock new];
        g_contexts = [NSMutableDictionary new];
        g_redirectedGraphs = [NSMutableSet new];
        g_graphClasses = [NSMutableSet new];
        g_observedAppIDs = [NSMutableSet new];
        g_allowedAppIDs = [NSSet set];
        g_photoRoute = [NSMutableArray new];
        g_pedidosDoAparelho = [NSMutableDictionary new];
        g_audioPackets = [NSMutableArray new];
        NSURLSessionConfiguration *audioConfig = [NSURLSessionConfiguration ephemeralSessionConfiguration];
        audioConfig.timeoutIntervalForRequest = 0.7;
        g_audioSession = [NSURLSession sessionWithConfiguration:audioConfig];
        g_controlQueue = dispatch_queue_create("com.aquiles.obsgraphbridge.control", DISPATCH_QUEUE_SERIAL);
        dispatch_async(g_controlQueue, ^{
            g_statusTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, g_controlQueue);
            dispatch_source_set_timer(g_statusTimer, DISPATCH_TIME_NOW, NSEC_PER_SEC, NSEC_PER_SEC/10);
            dispatch_source_set_event_handler(g_statusTimer, ^{ readControl(); installHooks(); saveStatus(); });
            dispatch_resume(g_statusTimer);
            g_audioTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, g_controlQueue);
            dispatch_source_set_timer(g_audioTimer, DISPATCH_TIME_NOW, NSEC_PER_MSEC * 40, NSEC_PER_MSEC * 10);
            dispatch_source_set_event_handler(g_audioTimer, ^{ fetchAudio(); });
            dispatch_resume(g_audioTimer);
        });
    }
}
