#import "Ponte.h"

unsigned long g_photoPrepareBypasses;
unsigned long g_photoStillRequests;
unsigned long g_photoPortRemaps;
unsigned long g_photoTimeMachineHandles;
unsigned long g_photoTimeMachineOutputEmits;
unsigned long g_photoTimeMachineCompleteChecks;
unsigned long g_photoTimeMachineCompleteTrue;
unsigned long g_photoTimeMachineConnectionsResumed;
unsigned long g_photoCoordinatorRenders;
unsigned long g_photoSyntheticWillCaptures;
unsigned long g_photoCoordinatorOutputEmits;
unsigned long g_photoGNRBypasses;
NSDictionary *g_lastPhotoStreamSettings;
NSDictionary *g_lastTimeMachineFrame;
NSDictionary *g_lastCoordinatorState;
NSDictionary *g_lastGNRFrame;
void (*g_originalDevicePrepare)(id, SEL, id);
void (*g_originalStreamPrepareStill)(id, SEL, id);
void (*g_originalTimeMachineRender)(id, SEL, CMSampleBufferRef, id);
void (*g_originalTimeMachineHandle)(id, SEL, CMSampleBufferRef);
BOOL (*g_originalTimeMachineComplete)(id, SEL);
void (*g_originalOutputEmit)(id, SEL, CMSampleBufferRef);
void (*g_originalCoordinatorRender)(id, SEL, CMSampleBufferRef, id);
void (*g_originalGNRRender)(id, SEL, CMSampleBufferRef, id);

static BOOL amostraComConfiguracaoDeFoto(CMSampleBufferRef amostra) {
    return amostra && CMGetAttachment(amostra, CFSTR("BWStillImageCaptureSettings"), NULL);
}

static CFTypeRef configuracaoDeFotoDaAmostra(CMSampleBufferRef amostra) {
    return CMGetAttachment(amostra, CFSTR("BWStillImageCaptureSettings"), NULL);
}

static NSString *nomeDaClasseOuNulo(id objeto) {
    return objeto ? NSStringFromClass(object_getClass(objeto)) : @"<nil>";
}

static BOOL concessaoVigente(void) {
    [g_lock lock];
    BOOL vigente = leaseValid();
    [g_lock unlock];
    return vigente;
}

static BOOL pedidoDeFotoAtivo(id configuracao) {
    if (!configuracao) return NO;
    return g_photoPrepareBypass && leaseValid();
}

static Ivar campoDoDispositivoDeCaptura(void) {
    if (!g_physicalClass) return NULL;
    Ivar campo = class_getInstanceVariable(g_physicalClass, "_captureDevice");
    if (!campo) return NULL;
    return ivar_getOffset(campo) == 96 ? campo : NULL;
}

static BOOL algumContextoRodandoUsaODispositivo(Ivar campo, id dispositivo) {
    for (OBSBridgeContext *contexto in g_contexts.allValues) {
        if (!contexto.running || !contexto.physical) continue;
        if (object_getIvar(contexto.physical, campo) == dispositivo) return YES;
    }
    return NO;
}

static BOOL reservarPreparoDoDispositivo(id dispositivo, id conclusao) {
    [g_lock lock];
    BOOL reservado = NO;
    Ivar campo = pedidoDeFotoAtivo(conclusao) ? campoDoDispositivoDeCaptura() : NULL;
    if (campo && algumContextoRodandoUsaODispositivo(campo, dispositivo)) {
        g_photoPrepareBypasses++;
        reservado = YES;
    }
    [g_lock unlock];
    return reservado;
}

void bridgeDevicePrepare(id device, SEL selector, id completion) {
    if (!reservarPreparoDoDispositivo(device, completion)) {
        g_originalDevicePrepare(device, selector, completion);
        return;
    }
    void (^reply)(int32_t) = [completion copy];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_MSEC * 100), g_controlQueue, ^{
        reply(0);
    });
}

static NSDictionary *resumoDoFluxoDaConfiguracao(id fluxo) {
    return @{
        @"portType":getObject(fluxo, "portType") ?: @"<nil>",
        @"expectedFrameCaptureCount":numericGetter(fluxo, "expectedFrameCaptureCount"),
        @"expectedTimeMachineFrameCaptureCount":numericGetter(fluxo, "expectedTimeMachineFrameCaptureCount"),
        @"timeMachineFrameCount":numericGetter(fluxo, "timeMachineFrameCount")
    };
}

static NSArray *resumoDosFluxosDaConfiguracao(id configuracao) {
    NSMutableArray *resumos = [NSMutableArray array];
    id fluxos = getObject(configuracao, "captureStreamSettings");
    if (![fluxos isKindOfClass:[NSArray class]]) return resumos;
    for (id fluxo in (NSArray *)fluxos) {
        if (resumos.count >= 4) break;
        [resumos addObject:resumoDoFluxoDaConfiguracao(fluxo)];
    }
    return resumos;
}

static void gravarConfiguracoesDoFluxo(id configuracao) {
    if (!pedidoDeFotoAtivo(configuracao)) return;
    NSArray *fluxos = resumoDosFluxosDaConfiguracao(configuracao);
    g_lastPhotoStreamSettings = @{
        @"settingsID":numericGetter(configuracao, "settingsID"),
        @"captureFlags":numericGetter(configuracao, "captureFlags"),
        @"captureType":numericGetter(configuracao, "captureType"),
        @"streams":fluxos
    };
}

static id grafoDoFluxo(id fluxo) {
    for (OBSBridgeContext *contexto in g_contexts.allValues) {
        if (!contexto.running) continue;
        if (getObject(contexto.physical, "captureStream") == fluxo) return contexto.graph;
    }
    return nil;
}

static BOOL contextoMestreRodandoDoGrafo(OBSBridgeContext *contexto, id grafo) {
    if (contexto.graph != grafo) return NO;
    return contexto.masterSource && contexto.running;
}

static BOOL guardarPedidoDeFoto(id fluxo, id configuracao) {
    if (!pedidoDeFotoAtivo(configuracao)) return NO;
    id grafo = grafoDoFluxo(fluxo);
    if (!grafo) return NO;
    for (OBSBridgeContext *contexto in g_contexts.allValues) {
        if (!contextoMestreRodandoDoGrafo(contexto, grafo)) continue;
        contexto.pendingPhotoSettings = configuracao;
        contexto.pendingPhotoStream = fluxo;
        g_photoStillRequests++;
        return YES;
    }
    return NO;
}

static void avisarCapturaDeFoto(id fluxo) {
    if (!hasABI(object_getClass(fluxo), "willCaptureStillImageFromFirmware", "v16@0:8")) return;
    ((void (*)(id, SEL))objc_msgSend)(fluxo, sel_registerName("willCaptureStillImageFromFirmware"));
    __atomic_add_fetch(&g_photoSyntheticWillCaptures, 1, __ATOMIC_RELAXED);
}

void bridgeStreamPrepareStill(id stream, SEL selector, id settings) {
    g_originalStreamPrepareStill(stream, selector, settings);
    [g_lock lock];
    gravarConfiguracoesDoFluxo(settings);
    BOOL avisar = guardarPedidoDeFoto(stream, settings);
    [g_lock unlock];
    if (avisar) avisarCapturaDeFoto(stream);
}

static NSDictionary *metadadosDoPedidoDaPonte(CMSampleBufferRef amostra) {
    if (!amostraComConfiguracaoDeFoto(amostra)) return nil;
    id metadados = (__bridge id)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
    if (![metadados isKindOfClass:[NSDictionary class]]) return nil;
    return [metadados[@"PortType"] isEqual:@"OBSBridgeStill"] ? metadados : nil;
}

static id saidaDoNoPorPorta(id no, NSString *porta) {
    return ((id (*)(id, SEL, id))objc_msgSend)(no, sel_registerName("outputForPortType:"), porta);
}

static void gravarQuadroDaMaquinaDeTempoRemapeado(id no, CMSampleBufferRef amostra) {
    id saidaTraseira = saidaDoNoPorPorta(no, @"PortTypeBack");
    id saidaDaPonte = saidaDoNoPorPorta(no, @"OBSBridgeStill");
    [g_lock lock];
    g_lastTimeMachineFrame = @{
        @"backOutput":@(saidaTraseira != nil),
        @"bridgeOutput":@(saidaDaPonte != nil),
        @"hasImage":@(CMSampleBufferGetImageBuffer(amostra) != NULL),
        @"settingsID":numericGetter((__bridge id)configuracaoDeFotoDaAmostra(amostra), "settingsID")
    };
    [g_lock unlock];
}

static NSString *portaDaCameraDoPedido(CMSampleBufferRef amostra) {
    id fluxos = getObject((__bridge id)configuracaoDeFotoDaAmostra(amostra), "captureStreamSettings");
    if (![fluxos isKindOfClass:[NSArray class]]) return portaDaCameraOuTraseira(nil);
    for (id fluxo in (NSArray *)fluxos) {
        id porta = getObject(fluxo, "portType");
        if ([porta isKindOfClass:[NSString class]] && [porta length] > 0) return portaDaCameraOuTraseira(porta);
    }
    return portaDaCameraOuTraseira(nil);
}

static void trocarPortaDoPedidoPelaDaCamera(CMSampleBufferRef amostra, NSDictionary *metadados) {
    NSMutableDictionary *reescritos = [metadados mutableCopy];
    reescritos[@"PortType"] = portaDaCameraDoPedido(amostra);
    CMSetAttachment(amostra, CFSTR("MetadataDictionary"),
        (__bridge CFTypeRef)reescritos, kCMAttachmentMode_ShouldPropagate);
    __atomic_add_fetch(&g_photoPortRemaps, 1, __ATOMIC_RELAXED);
}

void bridgeTimeMachineRender(id node, SEL selector, CMSampleBufferRef sample, id input) {
    NSDictionary *metadados = metadadosDoPedidoDaPonte(sample);
    if (metadados && concessaoVigente()) {
        gravarQuadroDaMaquinaDeTempoRemapeado(node, sample);
        trocarPortaDoPedidoPelaDaCamera(sample, metadados);
    }
    g_originalTimeMachineRender(node, selector, sample, input);
}

void bridgeTimeMachineHandle(id node, SEL selector, CMSampleBufferRef sample) {
    if (amostraComConfiguracaoDeFoto(sample))
        __atomic_add_fetch(&g_photoTimeMachineHandles, 1, __ATOMIC_RELAXED);
    g_originalTimeMachineHandle(node, selector, sample);
}

BOOL bridgeTimeMachineComplete(id node, SEL selector) {
    BOOL complete = g_originalTimeMachineComplete(node, selector);
    __atomic_add_fetch(&g_photoTimeMachineCompleteChecks, 1, __ATOMIC_RELAXED);
    if (complete) __atomic_add_fetch(&g_photoTimeMachineCompleteTrue, 1, __ATOMIC_RELAXED);
    return complete;
}

typedef struct {
    BOOL suspensa;
    BOOL soDeEventos;
} EstadoDaConexao;

static EstadoDaConexao estadoDaConexao(id conexao) {
    const uint8_t *bytes = conexao ? (const uint8_t *)(__bridge const void *)conexao : NULL;
    return (EstadoDaConexao){bytes && bytes[0x28] != 0, bytes && bytes[0x2c] != 0};
}

static size_t larguraDaAmostra(CMSampleBufferRef amostra) {
    CVImageBufferRef imagem = amostra ? CMSampleBufferGetImageBuffer(amostra) : NULL;
    return imagem ? CVPixelBufferGetWidth(imagem) : 0;
}

static BOOL pedidoDeFotoEmAndamento(void) {
    [g_lock lock];
    BOOL emAndamento = g_photoStillRequests > 0 && leaseValid();
    [g_lock unlock];
    return emAndamento;
}

static BOOL amostraParecidaComFoto(CMSampleBufferRef amostra) {
    if (amostraComConfiguracaoDeFoto(amostra)) return YES;
    return larguraDaAmostra(amostra) >= 3000;
}

static id noDeDestinoDaConexao(id conexao) {
    return getObject(getObject(conexao, "input"), "node");
}

static NSDictionary *entradaDaRotaDaFoto(id saida, id dono, CMSampleBufferRef amostra) {
    id conexao = getObject(saida, "connection");
    id destino = noDeDestinoDaConexao(conexao);
    EstadoDaConexao estado = estadoDaConexao(conexao);
    return @{
        @"source":NSStringFromClass(object_getClass(dono)),
        @"destination":nomeDaClasseOuNulo(destino),
        @"width":@(larguraDaAmostra(amostra)),
        @"hasSettings":@(amostraComConfiguracaoDeFoto(amostra)),
        @"hasConnection":@(conexao != nil),
        @"suspended":@(estado.suspensa),
        @"eventsOnly":@(estado.soDeEventos)
    };
}

static void registrarRotaDaFoto(id saida, id dono, CMSampleBufferRef amostra) {
    if (!dono || !amostra) return;
    if (!amostraParecidaComFoto(amostra)) return;
    if (!pedidoDeFotoEmAndamento()) return;
    NSDictionary *entrada = entradaDaRotaDaFoto(saida, dono, amostra);
    [g_lock lock];
    if (g_photoRoute.count < 64) [g_photoRoute addObject:entrada];
    [g_lock unlock];
}

static void contarEmissaoDoCoordenador(id dono, CMSampleBufferRef amostra) {
    if (!dono || !amostra) return;
    if (![dono isKindOfClass:objc_getClass("BWStillImageCoordinatorNode")]) return;
    __atomic_add_fetch(&g_photoCoordinatorOutputEmits, 1, __ATOMIC_RELAXED);
}

static NSDictionary *quadroEmitidoPelaMaquinaDeTempo(id destino, id conexao, EstadoDaConexao estado, CMSampleBufferRef amostra) {
    return @{
        @"backOutput":@YES,
        @"destination":nomeDaClasseOuNulo(destino),
        @"hasConnection":@(conexao != nil),
        @"suspendedBeforeEmit":@(estado.suspensa),
        @"eventsOnlyBeforeEmit":@(estado.soDeEventos),
        @"hasImage":@(CMSampleBufferGetImageBuffer(amostra) != NULL),
        @"settingsID":numericGetter((__bridge id)configuracaoDeFotoDaAmostra(amostra), "settingsID")
    };
}

static void retomarConexaoDaMaquinaDeTempo(id conexao, EstadoDaConexao estado) {
    if (!conexao) return;
    if (!estado.suspensa && !estado.soDeEventos) return;
    if (!hasABI(object_getClass(conexao), "resumeForEventsOnly:", "v20@0:8B16")) return;
    ((void (*)(id, SEL, BOOL))objc_msgSend)(conexao, sel_registerName("resumeForEventsOnly:"), NO);
    __atomic_add_fetch(&g_photoTimeMachineConnectionsResumed, 1, __ATOMIC_RELAXED);
}

static void tratarEmissaoDaMaquinaDeTempo(id saida, id dono, CMSampleBufferRef amostra) {
    if (!dono || !amostra) return;
    if (![dono isKindOfClass:objc_getClass("BWStillImageTimeMachineFrameCoordinatorNode")]) return;
    if (!amostraComConfiguracaoDeFoto(amostra)) return;
    __atomic_add_fetch(&g_photoTimeMachineOutputEmits, 1, __ATOMIC_RELAXED);
    id conexao = getObject(saida, "connection");
    id destino = noDeDestinoDaConexao(conexao);
    EstadoDaConexao estado = estadoDaConexao(conexao);
    [g_lock lock];
    BOOL ativa = leaseValid();
    g_lastTimeMachineFrame = quadroEmitidoPelaMaquinaDeTempo(destino, conexao, estado, amostra);
    [g_lock unlock];
    if (ativa) retomarConexaoDaMaquinaDeTempo(conexao, estado);
}

void bridgeOutputEmit(id output, SEL selector, CMSampleBufferRef sample) {
    id owner = getObject(output, "node");
    registrarRotaDaFoto(output, owner, sample);
    contarEmissaoDoCoordenador(owner, sample);
    tratarEmissaoDaMaquinaDeTempo(output, owner, sample);
    guardarMoldeDoSensor(owner, sample);
    g_originalOutputEmit(output, selector, sample);
}

static NSDictionary *retratoDoCoordenador(id no) {
    id resolvida = ivarObject(no, "_currentResolvedStillImageCaptureSettings");
    id recebidas = ivarObject(no, "_receivedImagesOrErrorsForRequestByPortType");
    return @{
        @"active":ivarNumber(no, "_active"),
        @"clientExpected":ivarNumber(no, "_clientExpectedImagesOrErrorsForRequest"),
        @"clientReceived":ivarNumber(no, "_clientReceivedImagesOrErrorsForRequest"),
        @"resolvedSettingsID":numericGetter(resolvida, "settingsID"),
        @"receivedByPort":recebidas ? [recebidas description] : @"<nil>",
        @"coordinatorOutputEmits":@(__atomic_load_n(&g_photoCoordinatorOutputEmits, __ATOMIC_RELAXED))
    };
}

static void gravarRetratoDoCoordenadorDepois(id no) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_MSEC * 250), g_controlQueue, ^{
        NSDictionary *retrato = retratoDoCoordenador(no);
        [g_lock lock];
        g_lastCoordinatorState = retrato;
        [g_lock unlock];
    });
}

void bridgeCoordinatorRender(id node, SEL selector, CMSampleBufferRef sample, id input) {
    BOOL tagged = amostraComConfiguracaoDeFoto(sample);
    if (tagged)
        __atomic_add_fetch(&g_photoCoordinatorRenders, 1, __ATOMIC_RELAXED);
    g_originalCoordinatorRender(node, selector, sample, input);
    if (tagged) gravarRetratoDoCoordenadorDepois(node);
}

static BOOL desvioDoGNRAtivo(CMSampleBufferRef amostra) {
    if (!amostraComConfiguracaoDeFoto(amostra)) return NO;
    return concessaoVigente();
}

static NSArray *saidasConectadas(id no) {
    NSMutableArray *conectadas = [NSMutableArray array];
    id saidas = getObject(no, "outputs");
    if (![saidas isKindOfClass:[NSArray class]]) return conectadas;
    for (id saida in (NSArray *)saidas) {
        if (getObject(saida, "connection")) [conectadas addObject:saida];
    }
    return conectadas;
}

static id saidaUnica(NSArray *conectadas) {
    return conectadas.count == 1 ? conectadas.firstObject : nil;
}

static NSString *descricaoDoFormatoAoVivo(id objeto) {
    NSString *descricao = [getObject(objeto, "liveFormat") description];
    if (!descricao) return @"<nil>";
    return descricao;
}

static NSString *dimensaoDaImagem(CVImageBufferRef imagem) {
    size_t largura = imagem ? CVPixelBufferGetWidth(imagem) : 0;
    size_t altura = imagem ? CVPixelBufferGetHeight(imagem) : 0;
    return [NSString stringWithFormat:@"%zu x %zu", largura, altura];
}

static NSString *codigoDoPixelDaImagem(CVImageBufferRef imagem) {
    OSType pixel = imagem ? CVPixelBufferGetPixelFormatType(imagem) : 0;
    char codigo[5] = {(char)(pixel >> 24), (char)(pixel >> 16),
                      (char)(pixel >> 8), (char)pixel, 0};
    return [NSString stringWithUTF8String:codigo] ?: @"<invalid>";
}

static BOOL formatoAceitaImagem(NSString *formato, CVImageBufferRef imagem) {
    if (!imagem) return NO;
    if (![formato containsString:dimensaoDaImagem(imagem)]) return NO;
    return [formato containsString:codigoDoPixelDaImagem(imagem)];
}

static NSDictionary *retratoDoQuadroDoGNR(NSArray *conectadas, id entrada, NSString *formatoDaSaida, CVImageBufferRef imagem) {
    return @{
        @"connectedOutputs":@(conectadas.count),
        @"inputFormat":descricaoDoFormatoAoVivo(entrada),
        @"outputFormat":formatoDaSaida,
        @"sampleDimensions":dimensaoDaImagem(imagem),
        @"samplePixelFormat":codigoDoPixelDaImagem(imagem),
        @"compatible":@(formatoAceitaImagem(formatoDaSaida, imagem))
    };
}

static void emitirNaSaidaDoGNR(id saida, CMSampleBufferRef amostra) {
    ((void (*)(id, SEL, CMSampleBufferRef))objc_msgSend)(saida,
        sel_registerName("emitSampleBuffer:"), amostra);
    __atomic_add_fetch(&g_photoGNRBypasses, 1, __ATOMIC_RELAXED);
}

void bridgeGNRRender(id node, SEL selector, CMSampleBufferRef sample, id input) {
    if (!desvioDoGNRAtivo(sample)) {
        g_originalGNRRender(node, selector, sample, input);
        return;
    }
    CVImageBufferRef imagem = CMSampleBufferGetImageBuffer(sample);
    NSArray *conectadas = saidasConectadas(node);
    id saida = saidaUnica(conectadas);
    NSString *formatoDaSaida = descricaoDoFormatoAoVivo(saida);
    NSDictionary *retrato = retratoDoQuadroDoGNR(conectadas, input, formatoDaSaida, imagem);
    [g_lock lock];
    g_lastGNRFrame = retrato;
    [g_lock unlock];
    if (formatoAceitaImagem(formatoDaSaida, imagem))
        emitirNaSaidaDoGNR(saida, sample);
    else
        g_originalGNRRender(node, selector, sample, input);
}
