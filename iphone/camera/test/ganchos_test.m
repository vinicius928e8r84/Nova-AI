#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#include "Ganchos.m"

static int falhas = 0;

static void conferir(NSString *nome, BOOL obtido, BOOL esperado) {
    BOOL ok = obtido == esperado;
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (!ok) falhas++;
}

struct AssinaturaDeTeste {
    const char *classe;
    const char *seletor;
    const char *abi;
};

struct GanchoDeTeste {
    struct AssinaturaDeTeste alvo;
    IMP substituto;
    IMP *original;
    BOOL essencial;
};

static const struct GanchoDeTeste esperados[] = {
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

static const struct AssinaturaDeTeste somenteRequisitos[] = {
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

static const struct AssinaturaDeTeste emitStillDoTeste = {
    "BWNodeOutput", "emitStillImageReferenceFrameBracketedCaptureSequenceNumberMessageWithSequenceNumber:", "v28@0:8q16"
};

#define TOTAL_DE_GANCHOS (sizeof(esperados) / sizeof(esperados[0]))
#define TOTAL_DE_REQUISITOS (sizeof(somenteRequisitos) / sizeof(somenteRequisitos[0]))

struct ChamadaGravada {
    Class classe;
    SEL seletor;
    IMP substituto;
    IMP *original;
};

static struct ChamadaGravada chamadas[64];
static NSUInteger quantidadeDeChamadas;
static IMP *originalQueFicaNulo;

static void metodoFalso(id objeto, SEL seletor) {}
static void sequenciaFalsa(id objeto, SEL seletor, long long numero) {}

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {
    if (quantidadeDeChamadas < 64) chamadas[quantidadeDeChamadas] = (struct ChamadaGravada){classe, seletor, substituto, original};
    quantidadeDeChamadas++;
    if (original && original != originalQueFicaNulo) *original = (IMP)metodoFalso;
}

static void registrarMetodo(struct AssinaturaDeTeste alvo, const char *abi, IMP implementacao) {
    Class classe = objc_getClass(alvo.classe);
    if (!classe) {
        classe = objc_allocateClassPair([NSObject class], alvo.classe, 0);
        objc_registerClassPair(classe);
    }
    class_addMethod(classe, sel_registerName(alvo.seletor), implementacao, abi);
}

static void descartarClasse(const char *nome) {
    Class classe = objc_getClass(nome);
    if (classe) objc_disposeClassPair(classe);
}

static void registrarConforme(const struct AssinaturaDeTeste *alvo, const struct AssinaturaDeTeste *quebrada, const char *abiQuebrada, IMP implementacao) {
    const char *abi = alvo == quebrada ? abiQuebrada : alvo->abi;
    if (!abi) return;
    registrarMetodo(*alvo, abi, implementacao);
}

static void montarClasses(const struct AssinaturaDeTeste *quebrada, const char *abiQuebrada) {
    for (NSUInteger i = 0; i < TOTAL_DE_GANCHOS; i++) descartarClasse(esperados[i].alvo.classe);
    for (NSUInteger i = 0; i < TOTAL_DE_REQUISITOS; i++) descartarClasse(somenteRequisitos[i].classe);
    for (NSUInteger i = 0; i < TOTAL_DE_GANCHOS; i++) registrarConforme(&esperados[i].alvo, quebrada, abiQuebrada, (IMP)metodoFalso);
    for (NSUInteger i = 0; i < TOTAL_DE_REQUISITOS; i++) registrarConforme(&somenteRequisitos[i], quebrada, abiQuebrada, (IMP)metodoFalso);
    registrarConforme(&emitStillDoTeste, quebrada, abiQuebrada, (IMP)sequenciaFalsa);
}

static void reiniciar(const struct AssinaturaDeTeste *quebrada, const char *abiQuebrada) {
    g_physicalClass = nil;
    montarClasses(quebrada, abiQuebrada);
    for (NSUInteger i = 0; i < TOTAL_DE_GANCHOS; i++) *esperados[i].original = NULL;
    g_originalPhysicalEmitSequence = NULL;
    g_hookAttempted = NO;
    g_hooksReady = NO;
    quantidadeDeChamadas = 0;
    originalQueFicaNulo = NULL;
}

static BOOL chamadaCorresponde(struct ChamadaGravada chamada, const struct GanchoDeTeste *gancho) {
    return chamada.classe == objc_getClass(gancho->alvo.classe) && chamada.seletor == sel_registerName(gancho->alvo.seletor)
        && chamada.substituto == gancho->substituto && chamada.original == gancho->original;
}

static BOOL chamadasNaOrdemSem(NSInteger faltante) {
    NSUInteger posicao = 0;
    for (NSUInteger i = 0; i < TOTAL_DE_GANCHOS; i++) {
        if ((NSInteger)i == faltante) continue;
        if (!chamadaCorresponde(chamadas[posicao++], &esperados[i])) return NO;
    }
    return YES;
}

static NSString *rotulo(struct AssinaturaDeTeste alvo) {
    return [NSString stringWithFormat:@"%s %s", alvo.classe, alvo.seletor];
}

static void todasAsAssinaturas(void) {
    reiniciar(NULL, NULL);
    installHooks();
    conferir(@"ganchos: com todas as assinaturas instala os 30 na ordem com seus originais", quantidadeDeChamadas == 30 && chamadasNaOrdemSem(-1), YES);
    conferir(@"ganchos: marca a ponte pronta", g_hooksReady, YES);
    conferir(@"ganchos: guarda a sequência original do emitStill", (IMP)g_originalPhysicalEmitSequence == (IMP)sequenciaFalsa, YES);
    conferir(@"ganchos: guarda a classe do nó físico", g_physicalClass == objc_getClass("BWMultiStreamCameraSourceNode"), YES);
}

static void instalaUmaVezSo(void) {
    reiniciar(NULL, NULL);
    installHooks();
    installHooks();
    conferir(@"ganchos: a segunda chamada não instala de novo", quantidadeDeChamadas == 30, YES);
}

static void assinaturaObrigatoriaFaltando(const struct AssinaturaDeTeste *alvo, const char *abiQuebrada) {
    reiniciar(alvo, abiQuebrada);
    installHooks();
    NSString *rotuloDoCaso = [NSString stringWithFormat:@"%@%s", rotulo(*alvo), abiQuebrada ? " com assinatura diferente" : " ausente"];
    conferir([@"ganchos: sem a assinatura obrigatória, não instala nenhum: " stringByAppendingString:rotuloDoCaso], quantidadeDeChamadas == 0 && !g_hooksReady && !g_hookAttempted, YES);
    conferir([@"ganchos: sem a assinatura obrigatória, guarda a classe do nó físico: " stringByAppendingString:rotuloDoCaso], g_physicalClass == objc_getClass("BWMultiStreamCameraSourceNode"), YES);
}

static void assinaturaOpcionalFaltando(NSInteger indice, const char *abiQuebrada) {
    reiniciar(&esperados[indice].alvo, abiQuebrada);
    installHooks();
    NSString *rotuloDoCaso = [NSString stringWithFormat:@"%@%s", rotulo(esperados[indice].alvo), abiQuebrada ? " com assinatura diferente" : " ausente"];
    conferir([@"ganchos: sem a assinatura opcional, instala os 29 outros na ordem: " stringByAppendingString:rotuloDoCaso],
        quantidadeDeChamadas == 29 && chamadasNaOrdemSem(indice) && g_hooksReady && g_hookAttempted, YES);
}

static void semASequenciaDoEmitStill(void) {
    reiniciar(&emitStillDoTeste, NULL);
    installHooks();
    conferir(@"ganchos: sem a assinatura do emitStill, instala os 30 e deixa a sequência nula", quantidadeDeChamadas == 30 && chamadasNaOrdemSem(-1) && g_originalPhysicalEmitSequence == NULL && g_hooksReady, YES);
}

static void originalQueNaoVolta(NSInteger indice) {
    reiniciar(NULL, NULL);
    originalQueFicaNulo = esperados[indice].original;
    installHooks();
    conferir([@"ganchos: sem o original, a ponte pronta só cai nos essenciais: " stringByAppendingString:rotulo(esperados[indice].alvo)],
        g_hooksReady, !esperados[indice].essencial);
}

static void construtorForaDoMediaserverd(void) {
    g_lock = nil;
    g_controlQueue = NULL;
    iniciarPonte();
    conferir(@"construtor: fora do mediaserverd não monta nada", g_lock == nil && g_contexts == nil && g_controlQueue == NULL && g_audioSession == nil, YES);
}

int main(void) {
    @autoreleasepool {
        todasAsAssinaturas();
        instalaUmaVezSo();
        for (NSUInteger i = 0; i < TOTAL_DE_REQUISITOS; i++) assinaturaObrigatoriaFaltando(&somenteRequisitos[i], NULL);
        for (NSUInteger i = 0; i < TOTAL_DE_GANCHOS; i++) {
            if (esperados[i].essencial) assinaturaObrigatoriaFaltando(&esperados[i].alvo, NULL);
            else assinaturaOpcionalFaltando(i, NULL);
            originalQueNaoVolta(i);
        }
        assinaturaObrigatoriaFaltando(&esperados[17].alvo, "v8@0:4");
        assinaturaOpcionalFaltando(16, "v8@0:4");
        semASequenciaDoEmitStill();
        construtorForaDoMediaserverd();
    }
    printf(falhas ? "GANCHOS: %d FALHAS\n" : "GANCHOS: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
