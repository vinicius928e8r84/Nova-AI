#import "Ponte.h"

Class g_physicalClass;
static Class g_softwareSourceClass;
BOOL g_faulted;
NSMutableSet<NSValue *> *g_grafosComFalha;
unsigned long g_faultsCleared;
unsigned long g_redirected;
unsigned long g_contextLimitHits;
unsigned long g_startHookDispatchMisses;
unsigned long g_recordConnections;
NSMutableDictionary<NSValue *, NSValue *> *g_fisicosDevolvidos;
BOOL (*g_originalConnect)(id, SEL, id, id, id);

typedef struct {
    __unsafe_unretained id graph;
    SEL selector;
    __unsafe_unretained id output;
    __unsafe_unretained id input;
    __unsafe_unretained id stage;
} ConnectCall;

typedef struct {
    BOOL active;
    BOOL previouslyRedirected;
} ConnectLease;

@implementation OBSBridgeContext
@end

void marcarFalhaDoGrafo(id graph) {
    [g_lock lock];
    if (!g_grafosComFalha) g_grafosComFalha = [NSMutableSet new];
    [g_grafosComFalha addObject:[NSValue valueWithPointer:(__bridge const void *)graph]];
    g_faulted = YES;
    [g_lock unlock];
}

void soltarFalhaDoGrafo(id graph) {
    NSValue *key = [NSValue valueWithPointer:(__bridge const void *)graph];
    [g_lock lock];
    if ([g_grafosComFalha containsObject:key]) {
        [g_grafosComFalha removeObject:key];
        if (g_grafosComFalha.count == 0) { g_faulted = NO; g_faultsCleared++; }
    }
    [g_lock unlock];
}

static OBSBridgeContext *contextForGraphAndPhysical(id graph, id physical) {
    NSValue *key = [NSValue valueWithPointer:(__bridge const void *)physical];
    OBSBridgeContext *ctx = g_contexts[key];
    if (!ctx) {
        if (g_contexts.count >= 4) {
            g_contextLimitHits++;
            marcarFalhaDoGrafo(graph);
            return nil;
        }
        ctx = [OBSBridgeContext new];
        ctx.graph = graph; ctx.physical = physical;
        ctx.masterSource = YES;
        for (OBSBridgeContext *existing in g_contexts.allValues)
            if (existing.graph == graph) { ctx.masterSource = NO; break; }
        g_contexts[key] = ctx;
    }
    return ctx;
}

static BOOL addNodeToGraph(id graph, id node) {
    id error = nil;
    return node && ((BOOL (*)(id, SEL, id, id *))objc_msgSend)(graph, sel_registerName("addNode:error:"), node, &error);
}

static Class softwareSourceClass(void) {
    if (g_softwareSourceClass) return g_softwareSourceClass;
    Class base = objc_getClass("BWDeferredProcessingSourceNode");
    if (!base) return nil;
    Class created = objc_allocateClassPair(base, "OBSBridgeSoftwareSource", 0);
    if (!created) return nil;
    IMP clockIMP = imp_implementationWithBlock(^id(id self) {
        return (__bridge id)CMClockGetHostTimeClock();
    });
    if (!class_addMethod(created, sel_registerName("clock"), clockIMP, "@16@0:8")) {
        objc_disposeClassPair(created);
        return nil;
    }
    objc_registerClassPair(created);
    g_softwareSourceClass = created;
    return created;
}

static NSDictionary *videoAttributes(NSUInteger width, NSUInteger height, OSType pixelFormat) {
    return @{
        (id)kCVPixelBufferWidthKey:@(width), (id)kCVPixelBufferHeightKey:@(height),
        (id)kCVPixelBufferPixelFormatTypeKey:@(pixelFormat)
    };
}

static id createVideoSourceWithAttributes(id graph, NSString *port, NSDictionary *attributes) {
    Class sourceClass = softwareSourceClass();
    if (!sourceClass) return nil;
    id node = ((id (*)(id, SEL, id, id, int))objc_msgSend)(
        ((id (*)(id, SEL))objc_msgSend)(sourceClass, sel_registerName("alloc")),
        sel_registerName("initWithPortTypes:attributes:colorSpaceProperties:"), @[port], attributes, 3);
    return addNodeToGraph(graph, node) ? node : nil;
}

static id createVideoSource(id graph, NSString *port, NSUInteger width, NSUInteger height) {
    return createVideoSourceWithAttributes(graph, port,
        videoAttributes(width, height, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange));
}

static id createMetadataSource(id graph) {
    NSArray *identifiers = @[@"mdta/com.apple.quicktime.detected-face",
        @"mdta/com.apple.quicktime.detected-human-body", @"mdta/com.apple.quicktime.detected-cat-body",
        @"mdta/com.apple.quicktime.detected-dog-body", @"mdta/com.apple.quicktime.detected-salient-object"];
    NSMutableArray *specs = [NSMutableArray array];
    for (NSString *identifier in identifiers)
        [specs addObject:@{(id)kCMMetadataFormatDescriptionMetadataSpecificationKey_Identifier:identifier,
                           (id)kCMMetadataFormatDescriptionMetadataSpecificationKey_DataType:(id)kCMMetadataBaseDataType_RawData}];
    CMMetadataFormatDescriptionRef format = NULL;
    if (CMMetadataFormatDescriptionCreateWithMetadataSpecifications(NULL, kCMMetadataFormatType_Boxed,
        (__bridge CFArrayRef)specs, &format) != noErr || !format) return nil;
    Class cls = objc_getClass("BWMetadataSourceNode");
    id node = ((id (*)(id, SEL, CMFormatDescriptionRef, CMClockRef))objc_msgSend)(
        ((id (*)(id, SEL))objc_msgSend)(cls, sel_registerName("alloc")),
        sel_registerName("initWithFormatDescription:clock:"), format, CMClockGetHostTimeClock());
    CFRelease(format);
    return addNodeToGraph(graph, node) ? node : nil;
}

static id createRecordFunnel(id graph) {
    Class funnelClass = objc_getClass("BWFunnelNode");
    if (!hasABI(funnelClass, "initWithNumberOfInputs:mediaType:", "@24@0:8i16I20")) return nil;
    id funnel = ((id (*)(id, SEL, int32_t, uint32_t))objc_msgSend)(
        ((id (*)(id, SEL))objc_msgSend)(funnelClass, sel_registerName("alloc")),
        sel_registerName("initWithNumberOfInputs:mediaType:"), 2, kCMMediaType_Video);
    return addNodeToGraph(graph, funnel) ? funnel : nil;
}

static id outputForPort(id source, NSString *port) {
    return ((id (*)(id, SEL, id))objc_msgSend)(source, sel_registerName("outputForPortType:"), port);
}

static BOOL forwardConnectBetween(const ConnectCall *call, id output, id input) {
    return g_originalConnect(call->graph, call->selector, output, input, call->stage);
}

static BOOL forwardConnect(const ConnectCall *call) {
    return forwardConnectBetween(call, call->output, call->input);
}

static NSValue *keyForObject(id object) {
    return [NSValue valueWithPointer:(__bridge const void *)object];
}

static ConnectLease readConnectLease(id graph, id appID) {
    ConnectLease lease;
    [g_lock lock];
    if ([appID isKindOfClass:[NSString class]] && g_observedAppIDs.count < 32)
        [g_observedAppIDs addObject:appID];
    lease.active = leaseValid();
    lease.previouslyRedirected = [g_redirectedGraphs containsObject:keyForObject(graph)];
    [g_lock unlock];
    return lease;
}

static OBSBridgeContext *masterContextForGraph(id graph) {
    [g_lock lock];
    OBSBridgeContext *found = nil;
    for (OBSBridgeContext *candidate in g_contexts.allValues)
        if (candidate.graph == graph && candidate.masterSource) { found = candidate; break; }
    [g_lock unlock];
    return found;
}

typedef struct {
    __unsafe_unretained id output;
    __unsafe_unretained id input;
} LigacaoDaGravacao;

static const char *const kListasDoGrafo[3] = {"_nodes", "_sourceNodes", "_connections"};

static BOOL grafoComListas(id graph) {
    for (int i = 0; i < 3; i++) {
        Ivar ivar = graph ? class_getInstanceVariable(object_getClass(graph), kListasDoGrafo[i]) : NULL;
        if (!ivar || ![object_getIvar(graph, ivar) isKindOfClass:[NSMutableArray class]]) return NO;
    }
    return YES;
}

static void tirarDasListasDoGrafo(id graph, id objeto) {
    if (!objeto || !grafoComListas(graph)) return;
    for (int i = 0; i < 3; i++) [ivarObject(graph, kListasDoGrafo[i]) removeObjectIdenticalTo:objeto];
}

static void soltarLigacaoDaEntrada(id graph, id input) {
    id conexao = getObject(input, "connection");
    if (!hasABI(object_getClass(conexao), "detach", "B16@0:8")) return;
    ((BOOL (*)(id, SEL))objc_msgSend)(conexao, sel_registerName("detach"));
    tirarDasListasDoGrafo(graph, conexao);
}

static void tirarDoGrafo(id graph, id node) {
    tirarDasListasDoGrafo(graph, node);
    if (hasABI(object_getClass(node), "setGraph:", "v24@0:8@16"))
        ((void (*)(id, SEL, id))objc_msgSend)(node, sel_registerName("setGraph:"), nil);
}

static void desfazerGravacaoDireta(const ConnectCall *call, OBSBridgeContext *ctx,
                                   const LigacaoDaGravacao *ligacoes, NSUInteger feitas) {
    while (feitas > 0) soltarLigacaoDaEntrada(call->graph, ligacoes[--feitas].input);
    tirarDoGrafo(call->graph, ctx.recordFunnel);
    tirarDoGrafo(call->graph, ctx.recordSource);
    ctx.recordSource = nil;
    ctx.recordFunnel = nil;
    ctx.recordInputs = nil;
}

static BOOL connectRecordingChain(const ConnectCall *call, OBSBridgeContext *ctx, id replacement, NSArray *inputs) {
    id saidaDoFunil = getObject(ctx.recordFunnel, "output");
    LigacaoDaGravacao ligacoes[3] = {{call->output, inputs[0]}, {replacement, inputs[1]}, {saidaDoFunil, call->input}};
    NSUInteger feitas = 0;
    @try {
        while (feitas < 3 && forwardConnectBetween(call, ligacoes[feitas].output, ligacoes[feitas].input)) feitas++;
    } @catch (NSException *exception) {
        desfazerGravacaoDireta(call, ctx, ligacoes, feitas);
        forwardConnect(call);
        @throw;
    }
    if (feitas == 3) return YES;
    desfazerGravacaoDireta(call, ctx, ligacoes, feitas);
    return NO;
}

static NSArray *recordFunnelInputs(id funnel) {
    NSArray *inputs = getObject(funnel, "inputs");
    BOOL usable = [inputs isKindOfClass:[NSArray class]] && inputs.count == 2;
    return usable ? inputs : nil;
}

static BOOL connectRecordingFunnel(const ConnectCall *call) {
    OBSBridgeContext *recordContext = masterContextForGraph(call->graph);
    if (!recordContext || recordContext.recordSource || !grafoComListas(call->graph)) return forwardConnect(call);
    TamanhoDeSaida gravacao = tamanhoDaGravacao(recordContext.portaDaCamera);
    id recordSource = createVideoSourceWithAttributes(call->graph, @"OBSBridgeRecord",
        videoAttributes(gravacao.largura, gravacao.altura, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange));
    id funnel = recordSource ? createRecordFunnel(call->graph) : nil;
    NSArray *inputs = recordFunnelInputs(funnel);
    if (!inputs) return forwardConnect(call);
    recordContext.recordSource = recordSource;
    recordContext.recordFunnel = funnel;
    recordContext.recordInputs = @[inputs[0], inputs[1], call->input];
    if (!connectRecordingChain(call, recordContext, outputForPort(recordSource, @"OBSBridgeRecord"), inputs))
        return forwardConnect(call);
    [g_lock lock];
    g_recordConnections++;
    [g_lock unlock];
    return YES;
}

static BOOL isRecordingCompressor(id destination) {
    return [NSStringFromClass(object_getClass(destination)) isEqual:@"BWVideoCompressorNode"];
}

static void noteRedirectedGraph(id graph) {
    [g_lock lock];
    [g_redirectedGraphs addObject:keyForObject(graph)];
    [g_grafosEsquecidos removeObject:keyForObject(graph)];
    if (g_graphClasses.count < 8) [g_graphClasses addObject:NSStringFromClass(object_getClass(graph))];
    if (class_getMethodImplementation(object_getClass(graph), sel_registerName("start:")) != (IMP)bridgeGraphStart)
        g_startHookDispatchMisses++;
    [g_lock unlock];
}

static TamanhoDeSaida tamanhoDaSaida(id output) {
    TamanhoDeSaida nenhum = {0, 0};
    id format = getObject(output, "liveFormat") ?: getObject(output, "format");
    if (!format || CMFormatDescriptionGetMediaType((__bridge CMFormatDescriptionRef)format) != kCMMediaType_Video)
        return nenhum;
    CMVideoDimensions dims = CMVideoFormatDescriptionGetDimensions((__bridge CMVideoFormatDescriptionRef)format);
    return (TamanhoDeSaida){(size_t)MAX(dims.width, 0), (size_t)MAX(dims.height, 0)};
}

static id saidaDaPorta(id no, NSString *porta) {
    if (!hasABI(object_getClass(no), "outputForPortType:", "@24@0:8@16")) return nil;
    @try { return ((id (*)(id, SEL, id))objc_msgSend)(no, sel_registerName("outputForPortType:"), porta); }
    @catch (NSException *exception) { return nil; }
}

static BOOL saidaEhDaFrontal(id physical, id output) {
    id saidaFrontal = saidaDaPorta(physical, @"PortTypeFront");
    if (saidaFrontal && saidaFrontal == output) return YES;
    return portaEhFrontal(getObject(getObject(physical, "captureStream"), "portType"));
}

static void guardarCameraDoContexto(OBSBridgeContext *ctx, id physical, id output) {
    if (ctx.portaDaCamera) return;
    ctx.portaDaCamera = portaDaCameraOuTraseira(saidaEhDaFrontal(physical, output) ? @"PortTypeFront" : nil);
}

static id videoReplacementOutput(OBSBridgeContext *ctx, const ConnectCall *call) {
    if (!ctx.videoSource) {
        TamanhoDeSaida previa = tamanhoDaPrevia(ctx.portaDaCamera, tamanhoDaSaida(call->output));
        ctx.videoWidth = previa.largura; ctx.videoHeight = previa.altura;
        ctx.videoSource = createVideoSource(call->graph, @"OBSBridgeVideo", previa.largura, previa.altura);
    }
    return outputForPort(ctx.videoSource, @"OBSBridgeVideo");
}

static id secondImageReplacementOutput(OBSBridgeContext *ctx, id graph) {
    if (!ctx.secondImageSource)
        ctx.secondImageSource = createVideoSource(graph, @"OBSBridgeSecondImage", ctx.videoWidth, ctx.videoHeight);
    return outputForPort(ctx.secondImageSource, @"OBSBridgeSecondImage");
}

static id stillReplacementOutput(OBSBridgeContext *ctx, const ConnectCall *call) {
    if (!ctx.stillSource) {
        TamanhoDeSaida foto = tamanhoDaFoto(ctx.portaDaCamera, formatoEhDeVideo((TamanhoDeSaida){ctx.videoWidth, ctx.videoHeight}));
        ctx.stillSource = createVideoSource(call->graph, @"OBSBridgeStill", foto.largura, foto.altura);
    }
    return outputForPort(ctx.stillSource, @"OBSBridgeStill");
}

static id metadataReplacementOutput(OBSBridgeContext *ctx, id graph) {
    if (!ctx.metadataSource) ctx.metadataSource = createMetadataSource(graph);
    return getObject(ctx.metadataSource, "output");
}

static id replacementOutputForRole(OBSBridgeContext *ctx, NSString *role, const ConnectCall *call) {
    if ([role isEqual:@"video"]) return videoReplacementOutput(ctx, call);
    if ([role isEqual:@"segundaImagem"]) return secondImageReplacementOutput(ctx, call->graph);
    if ([role isEqual:@"still"]) return stillReplacementOutput(ctx, call);
    return metadataReplacementOutput(ctx, call->graph);
}

static void markRoleConnected(OBSBridgeContext *ctx, NSString *role, id output) {
    if ([role isEqual:@"video"]) { ctx.videoConnected = YES; ctx.replacedVideoOutput = output; }
    else if ([role isEqual:@"segundaImagem"]) ctx.secondImageConnected = YES;
    else if ([role isEqual:@"still"]) ctx.stillConnected = YES;
    else ctx.metadataConnected = YES;
}

static BOOL connectThroughReplacement(const ConnectCall *call, OBSBridgeContext *ctx, NSString *role) {
    id replacement = replacementOutputForRole(ctx, role, call);
    if (!replacement || !forwardConnectBetween(call, replacement, call->input)) return NO;
    noteRedirectedGraph(call->graph);
    [g_lock lock];
    markRoleConnected(ctx, role, call->output);
    g_redirected++;
    [g_lock unlock];
    return YES;
}

static void devolverFisico(id physical, id graph) {
    [g_lock lock];
    if (!g_fisicosDevolvidos) g_fisicosDevolvidos = [NSMutableDictionary new];
    g_fisicosDevolvidos[keyForObject(physical)] = keyForObject(graph);
    [g_lock unlock];
}

BOOL fisicoDevolvido(id physical) {
    [g_lock lock];
    BOOL devolvido = g_fisicosDevolvidos[keyForObject(physical)] != nil;
    [g_lock unlock];
    return devolvido;
}

void esquecerFisicosDevolvidos(id graph) {
    [g_lock lock];
    NSValue *grafo = keyForObject(graph);
    for (NSValue *fisico in [g_fisicosDevolvidos allKeysForObject:grafo]) [g_fisicosDevolvidos removeObjectForKey:fisico];
    [g_lock unlock];
}

static BOOL ligarPeloFisicoReal(const ConnectCall *call, id physical) {
    devolverFisico(physical, call->graph);
    return forwardConnect(call);
}

static void registrarExcecaoDaLigacao(NSException *exception) {
    NSString *razao = [NSString stringWithFormat:@"connect %@: %@", exception.name, exception.reason ?: @""];
    NSLog(@"OBSGraphBridge: %@", razao);
    [g_lock lock];
    g_lastCommitError = razao;
    [g_lock unlock];
}

static NSString *chaveDaFonte(NSString *role) {
    return @{@"video": @"videoSource", @"segundaImagem": @"secondImageSource", @"still": @"stillSource"}[role] ?: @"metadataSource";
}

static void tirarFonteRecusada(id graph, OBSBridgeContext *ctx, NSString *chave) {
    if (grafoComListas(graph)) tirarDoGrafo(graph, [ctx valueForKey:chave]);
    [ctx setValue:nil forKey:chave];
}

static BOOL tentarSubstituto(const ConnectCall *call, OBSBridgeContext *ctx, id physical, NSString *role) {
    NSString *chave = chaveDaFonte(role);
    BOOL fonteNova = [ctx valueForKey:chave] == nil;
    @try {
        guardarCameraDoContexto(ctx, physical, call->output);
        if (connectThroughReplacement(call, ctx, role)) return YES;
    } @catch (NSException *exception) {
        registrarExcecaoDaLigacao(exception);
    }
    if (fonteNova) tirarFonteRecusada(call->graph, ctx, chave);
    return NO;
}

static NSString *papelNoContexto(id physical, id output, OBSBridgeContext *ctx) {
    NSString *role = roleForOutput(physical, output);
    BOOL imagem = [role isEqual:@"video"] || (!role && ehSaidaDePrevia(physical, output));
    if (!imagem) return role;
    id dona = ctx.replacedVideoOutput;
    return dona && dona != output ? @"segundaImagem" : @"video";
}

static BOOL saidaSubstituivel(id physical, id output) {
    return roleForOutput(physical, output) != nil || ehSaidaDePrevia(physical, output);
}

static BOOL levaMidiaAnexa(id output) {
    return [getObject(output, "specifiedAttachedMediaKeys") count] > 0;
}

static OBSBridgeContext *contextoDoFisico(id graph, id physical) {
    [g_lock lock];
    OBSBridgeContext *ctx = contextForGraphAndPhysical(graph, physical);
    [g_lock unlock];
    return ctx;
}

static BOOL connectPhysicalOutput(const ConnectCall *call, id physical) {
    if (!saidaSubstituivel(physical, call->output) || fisicoDevolvido(physical)) return forwardConnect(call);
    if (levaMidiaAnexa(call->output)) return ligarPeloFisicoReal(call, physical);
    OBSBridgeContext *ctx = contextoDoFisico(call->graph, physical);
    if (ctx && tentarSubstituto(call, ctx, physical, papelNoContexto(physical, call->output, ctx))) return YES;
    marcarFalhaDoGrafo(call->graph);
    return ligarPeloFisicoReal(call, physical);
}

static BOOL isDirectRecordingConnect(const ConnectCall *call, ConnectLease lease) {
    if (!g_directRecording || !lease.previouslyRedirected) return NO;
    return isRecordingCompressor(getObject(call->input, "node"));
}

static id fisicoDaSaida(id output) {
    id node = getObject(output, "node");
    return node && [node isKindOfClass:g_physicalClass] ? node : nil;
}

static BOOL connectUnderLease(const ConnectCall *call, ConnectLease lease) {
    if (isDirectRecordingConnect(call, lease)) return connectRecordingFunnel(call);
    id physical = fisicoDaSaida(call->output);
    if (!physical) return forwardConnect(call);
    return connectPhysicalOutput(call, physical);
}

static BOOL connectWithoutLease(const ConnectCall *call, ConnectLease lease) {
    id physical = lease.previouslyRedirected ? fisicoDaSaida(call->output) : nil;
    if (physical && saidaSubstituivel(physical, call->output)) return ligarPeloFisicoReal(call, physical);
    return forwardConnect(call);
}

BOOL redirectedConnect(id graph, SEL selector, id output, id input, id stage) {
    @autoreleasepool {
        if (!g_originalConnect) return NO;
        ConnectCall call = {graph, selector, output, input, stage};
        id appID = getObject(graph, "applicationID");
        ConnectLease lease = readConnectLease(graph, appID);
        if (!lease.active || !appAllowed(appID)) return connectWithoutLease(&call, lease);
        return connectUnderLease(&call, lease);
    }
}
