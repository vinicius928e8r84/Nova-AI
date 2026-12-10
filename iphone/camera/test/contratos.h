static NSData *controleDeTeste;
static NSData *estadoGravado;
static NSString *caminhoGravado;
static IMP serializarOriginal;

@interface ArquivoDeEstadoDeTeste : NSObject
- (BOOL)writeToFile:(NSString *)caminho options:(NSDataWritingOptions)opcoes error:(NSError **)erro;
@end

@implementation ArquivoDeEstadoDeTeste
- (BOOL)writeToFile:(NSString *)caminho options:(NSDataWritingOptions)opcoes error:(NSError **)erro {
    caminhoGravado = caminho;
    return YES;
}
@end

static NSData *lerControleDeTeste(id classe, SEL metodo, NSString *caminho) {
    if (![caminho isEqualToString:@"/var/tmp/obs-graph-bridge-control.json"]) return nil;
    return controleDeTeste;
}

static IMP serializadorDeEstadoDeTeste(void) {
    return imp_implementationWithBlock(^id(id classe, id objeto, NSJSONWritingOptions opcoes, NSError **erro) {
        estadoGravado = ((NSData *(*)(id, SEL, id, NSJSONWritingOptions, NSError **))serializarOriginal)(classe, @selector(dataWithJSONObject:options:error:), objeto, opcoes, erro);
        return [ArquivoDeEstadoDeTeste new];
    });
}

static void gravarControleDeTeste(NSDictionary *controle) {
    controleDeTeste = [NSJSONSerialization dataWithJSONObject:controle options:0 error:nil];
    readControl();
}

static BOOL aceitaConcessaoELista(void) {
    return leaseValid() && appAllowed(@"teste.camera") && !appAllowed(@"com.apple.camera");
}

static BOOL usaUrlSocketEPrazo(NSString *url, NSString *socket, NSNumber *expira) {
    return [g_url isEqual:url] && [g_socket isEqual:socket] && g_expires == expira.doubleValue;
}

static BOOL aplicaOpcoesDeMidia(void) {
    return g_continuous && g_previewOnly && g_directRecording && g_videoInjection && g_audioInjection && g_photoPrepareBypass;
}

static BOOL aplicaFpsEPortaRemota(void) {
    return g_frameRate == 22 && [g_remoteQueuePortType isEqual:@"PortTypeFront"];
}

static void conferirControleCompleto(NSString *url, NSString *socket, NSNumber *expira) {
    gravarControleDeTeste(@{
        @"mode": @"inject", @"url": url, @"socket": socket, @"expiresAt": expira,
        @"appIDs": @[@"teste.camera"], @"continuous": @YES, @"previewOnly": @YES,
        @"directRecording": @YES, @"videoInjection": @YES, @"audioInjection": @YES,
        @"photoPrepareBypass": @YES, @"frameRate": @22, @"remoteQueuePortType": @"PortTypeFront"
    });
    conferir(@"controle: aceita concessão e aplicativo da lista", aceitaConcessaoELista(), YES);
    conferir(@"controle: usa URL, socket e prazo fornecidos", usaUrlSocketEPrazo(url, socket, expira), YES);
    conferir(@"controle: aplica as opções de vídeo, áudio e foto", aplicaOpcoesDeMidia(), YES);
    conferir(@"controle: aplica FPS e porta remota", aplicaFpsEPortaRemota(), YES);
}

static void conferirControleDaCamera(NSString *url, NSString *socket, NSNumber *expira) {
    NSMutableDictionary *controle = [@{
        @"mode": @"inject", @"url": url, @"socket": socket, @"expiresAt": expira, @"appID": @"com.apple.camera"
    } mutableCopy];
    gravarControleDeTeste(controle);
    conferir(@"controle: aceita appID singular da Câmera", leaseValid() && appAllowed(@"com.apple.camera"), YES);
    controle[@"mode"] = @"observe";
    gravarControleDeTeste(controle);
    conferir(@"controle: observe desliga a concessão", leaseValid(), NO);
}

static void contratoDoControle(void) {
    NSString *url = @"http://camera.invalid/s/0123456789abcdef0123456789abcdef/frame.jpg";
    NSString *socket = @"/var/tmp/.nb-0123.sock";
    NSNumber *expira = @([[NSDate date] timeIntervalSince1970] + 60);
    Method leitura = class_getClassMethod([NSData class], @selector(dataWithContentsOfFile:));
    IMP original = method_setImplementation(leitura, (IMP)lerControleDeTeste);
    conferirControleCompleto(url, socket, expira);
    conferirControleDaCamera(url, socket, expira);
    method_setImplementation(leitura, original);
}

static void contratoDoEstado(NSString *versao) {
    Method serializar = class_getClassMethod([NSJSONSerialization class], @selector(dataWithJSONObject:options:error:));
    serializarOriginal = method_setImplementation(serializar, serializadorDeEstadoDeTeste());
    g_observedAppIDs = [NSMutableSet set];
    g_graphClasses = [NSMutableSet set];
    saveStatus();
    method_setImplementation(serializar, serializarOriginal);
    NSDictionary *estado = estadoGravado ? [NSJSONSerialization JSONObjectWithData:estadoGravado options:0 error:nil] : nil;
    NSString *chaves = @"version pid observedAppIDs allowedAppIDs audioInjection audioQueued audioSequence audioReplaced "
        "audioDropped audioFetchFailures audioPcmReplaced audioPcmSilenced audioPcmUnreplaced audioPcmFetchFailures directRecording recordConnections videoInjection compressorImageSamples "
        "compressorControlSamples photoPrepareBypass photoPrepareBypasses photoPrepareHookReady photoStillHookReady "
        "photoStillRequests photoPortRemapHookReady photoPortRemaps lastPhotoStreamSettings lastTimeMachineFrame "
        "photoTimeMachineHandleHookReady photoTimeMachineHandles photoTimeMachineOutputEmits photoTimeMachineCompleteChecks "
        "photoTimeMachineCompleteTrue photoTimeMachineConnectionsResumed photoCoordinatorRenderHookReady photoCoordinatorRenders "
        "photoSyntheticWillCaptures photoSyntheticCompletions photoCoordinatorOutputEmits lastCoordinatorState photoRoute "
        "photoGNRHookReady photoGNRBypasses lastGNRFrame emittedRecord minimumBufferBudgets continuous targetFPS previewOnly "
        "timestamp hooksReady enabled faulted expiresAt sessions redirected suppressedStarts emittedVideo emittedStill "
        "fetchFailures graphStarts graphStartFailures graphStops contextLimitHits contextCount graphClasses startHookDispatchMisses "
        "graphCommits graphCommitFailures connectionsResumed remoteQueueRenders remoteQueuePortRemaps remoteQueueRenderFailures "
        "remoteQueuePortType graphStopsSkipped lastCommitError faultedGraphs faultsCleared graphsReleased forgottenGraphRenders";
    NSSet *esperadas = [NSSet setWithArray:[chaves componentsSeparatedByString:@" "]];
    conferir(@"estado: grava JSON com as 80 chaves", [caminhoGravado isEqual:@"/var/tmp/obs-graph-bridge-status.json"] && estado.count == 80 && [[NSSet setWithArray:estado.allKeys] isEqualToSet:esperadas], YES);
    conferir(@"estado: versão emitida igual à do pacote", versao.length > 0 && [estado[@"version"] isEqual:versao], YES);
}

struct GanchoDeTeste {
    const char *classe;
    const char *seletor;
    const char *abi;
    IMP substituto;
    IMP *original;
};

static struct GanchoDeTeste esperados[] = {
    {"BWQuickTimeMovieFileSinkNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24", (IMP)bridgeMovieSinkRender, (IMP *)&g_originalMovieSinkRender},
    {"BWRemoteQueueSinkNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24", (IMP)bridgeQueueSinkRender, (IMP *)&g_originalQueueSinkRender},
    {"BWFigVideoCaptureDevice", "prepareToCaptureStillImageNow:", "v24@0:8@?16", (IMP)bridgeDevicePrepare, (IMP *)&g_originalDevicePrepare},
    {"BWFigVideoCaptureStream", "prepareForStillImageCaptureFromFirmwareWithStillImageSettings:", "v24@0:8@16", (IMP)bridgeStreamPrepareStill, (IMP *)&g_originalStreamPrepareStill},
    {"BWStillImageTimeMachineFrameCoordinatorNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24", (IMP)bridgeTimeMachineRender, (IMP *)&g_originalTimeMachineRender},
    {"BWStillImageTimeMachineFrameCoordinatorNode", "_handleSampleBuffer:", "v24@0:8^{opaqueCMSampleBuffer=}16", (IMP)bridgeTimeMachineHandle, (IMP *)&g_originalTimeMachineHandle},
    {"BWStillImageTimeMachineFrameCoordinatorNode", "_isCaptureComplete", "B16@0:8", (IMP)bridgeTimeMachineComplete, (IMP *)&g_originalTimeMachineComplete},
    {"BWNodeOutput", "emitSampleBuffer:", "v24@0:8^{opaqueCMSampleBuffer=}16", (IMP)bridgeOutputEmit, (IMP *)&g_originalOutputEmit},
    {"BWStillImageCoordinatorNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24", (IMP)bridgeCoordinatorRender, (IMP *)&g_originalCoordinatorRender},
    {"BWGNRNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24", (IMP)bridgeGNRRender, (IMP *)&g_originalGNRRender},
    {"BWVideoCompressorNode", "renderSampleBuffer:forInput:", "v32@0:8^{opaqueCMSampleBuffer=}16@24", (IMP)bridgeCompressorRender, (IMP *)&g_originalCompressorRender},
    {"BWBackPressureNode", "setInitialSemaphoreValue:", "v20@0:8i16", (IMP)bridgeInitialSemaphore, (IMP *)&g_originalInitialSemaphore},
    {"BWGraph", "connectOutput:toInput:pipelineStage:", "B40@0:8@16@24@32", (IMP)redirectedConnect, (IMP *)&g_originalConnect},
    {"BWMultiStreamCameraSourceNode", "start:", "B24@0:8^@16", (IMP)suppressedPhysicalStart, (IMP *)&g_originalPhysicalStart},
    {"BWMultiStreamCameraSourceNode", "stop:", "B24@0:8^@16", (IMP)suppressedPhysicalStop, (IMP *)&g_originalPhysicalStop},
    {"BWMultiStreamCameraSourceNode", "allocateOrReuseBufferPoolsFromSourceNode:", "i24@0:8@16", (IMP)suppressedPhysicalPools, (IMP *)&g_originalPhysicalPools},
    {"BWMultiStreamCameraSourceNode", "clock", "@16@0:8", (IMP)physicalClockOverride, (IMP *)&g_originalPhysicalClock},
    {"BWGraph", "start:", "B24@0:8^@16", (IMP)bridgeGraphStart, (IMP *)&g_originalGraphStart},
    {"BWGraph", "stop:", "B24@0:8^@16", (IMP)bridgeGraphStop, (IMP *)&g_originalGraphStop},
    {"BWGraph", "commitConfigurationWithID:error:", "B32@0:8q16^@24", (IMP)bridgeGraphCommit, (IMP *)&g_originalGraphCommit},
    {"BWGraph", "startDeferredSourceNodesIfNeeded", "v16@0:8", (IMP)bridgeDeferredStartHook, (IMP *)&g_originalDeferredStart},
    {"BWGraph", "startDeferredNodePrepareIfNeededWithCompletionHandler:", "v24@0:8@?16", (IMP)bridgeDeferredPrepareHook, (IMP *)&g_originalDeferredPrepare},
};

static struct GanchoDeTeste requisitos[] = {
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

static NSUInteger quantidadeDeGanchos;
static BOOL ordemCorreta = YES;

static void metodoFalso(id objeto, SEL seletor) {}

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {
    if (quantidadeDeGanchos >= sizeof(esperados)/sizeof(esperados[0])) {
        ordemCorreta = NO;
        return;
    }
    struct GanchoDeTeste esperado = esperados[quantidadeDeGanchos++];
    ordemCorreta = ordemCorreta && classe == objc_getClass(esperado.classe) && seletor == sel_registerName(esperado.seletor)
        && substituto == esperado.substituto && original == esperado.original;
    if (original) *original = (IMP)metodoFalso;
}

static void adicionarMetodo(struct GanchoDeTeste gancho) {
    Class classe = objc_getClass(gancho.classe);
    if (!classe) {
        classe = objc_allocateClassPair([NSObject class], gancho.classe, 0);
        objc_registerClassPair(classe);
    }
    class_addMethod(classe, sel_registerName(gancho.seletor), (IMP)metodoFalso, gancho.abi);
}

static void contratoDosGanchos(void) {
    for (NSUInteger i = 0; i < sizeof(esperados)/sizeof(esperados[0]); i++) adicionarMetodo(esperados[i]);
    NSUInteger quantidade = sizeof(requisitos)/sizeof(requisitos[0]);
    for (NSUInteger i = 0; i + 1 < quantidade; i++) adicionarMetodo(requisitos[i]);
    installHooks();
    conferir(@"ganchos: sem assinatura obrigatória, não instala", quantidadeDeGanchos == 0 && !g_hooksReady, YES);
    adicionarMetodo(requisitos[quantidade - 1]);
    installHooks();
    conferir(@"ganchos: instala os 22 na ordem com seus originais", quantidadeDeGanchos == 22 && ordemCorreta && g_hooksReady, YES);
}
