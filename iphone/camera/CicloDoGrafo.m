#import "Ponte.h"

unsigned long g_suppressedStarts;
unsigned long g_graphStarts;
unsigned long g_graphStartFailures;
unsigned long g_graphStops;
unsigned long g_graphCommits;
unsigned long g_graphCommitFailures;
unsigned long g_connectionsResumed;
unsigned long g_graphStopsSkipped;
unsigned long g_graphsReleased;
NSMutableOrderedSet<NSValue *> *g_grafosEsquecidos;
unsigned long g_minimumBufferBudgets;
void (*g_originalInitialSemaphore)(id, SEL, int32_t);
NSString *g_lastCommitError;
BOOL (*g_originalPhysicalStart)(id, SEL, void *);
BOOL (*g_originalPhysicalStop)(id, SEL, void *);
BOOL (*g_originalPhysicalPools)(id, SEL, id);
id (*g_originalPhysicalClock)(id, SEL);
BOOL (*g_originalGraphStart)(id, SEL, void *);
void (*g_originalDeferredStart)(id, SEL);
void (*g_originalDeferredPrepare)(id, SEL, id);
BOOL (*g_originalGraphStop)(id, SEL, void *);
BOOL (*g_originalGraphCommit)(id, SEL, long long, id *);

static const NSUInteger kLimiteDeGrafosEsquecidos = 64;

static NSValue *chaveDe(id objeto) {
    return [NSValue valueWithPointer:(__bridge const void *)objeto];
}

static BOOL grafoRedirecionado(id graph) {
    return [g_redirectedGraphs containsObject:chaveDe(graph)];
}

static BOOL noMapeado(id node, id graph) {
    return g_contexts[chaveDe(node)] != nil || grafoRedirecionado(graph);
}

static BOOL fisicoNoMapa(id node) {
    [g_lock lock];
    BOOL mapped = g_contexts[chaveDe(node)] != nil;
    [g_lock unlock];
    return mapped && !fisicoDevolvido(node);
}

id physicalClockOverride(id node, SEL selector) {
    BOOL mapped = fisicoNoMapa(node);
    if (mapped) return (__bridge id)CMClockGetHostTimeClock();
    return g_originalPhysicalClock ? g_originalPhysicalClock(node, selector) : nil;
}

static void retomarConexao(id connection) {
    if (!connection) return;
    ((void (*)(id, SEL, BOOL))objc_msgSend)(connection, sel_registerName("resumeForEventsOnly:"), NO);
    g_connectionsResumed++;
}

static id conexaoDaSaida(id source, const char *getter, NSString *port) {
    id output = port
        ? ((id (*)(id, SEL, id))objc_msgSend)(source, sel_registerName(getter), port)
        : getObject(source, getter);
    return getObject(output, "connection");
}

static void retomarConexoesDasFontes(OBSBridgeContext *ctx) {
    id sources[5] = {ctx.videoSource, ctx.secondImageSource, ctx.stillSource, ctx.metadataSource, ctx.recordSource};
    const char *getters[5] = {"outputForPortType:", "outputForPortType:", "outputForPortType:", "output", "outputForPortType:"};
    NSString *ports[5] = {@"OBSBridgeVideo", @"OBSBridgeSecondImage", @"OBSBridgeStill", nil, @"OBSBridgeRecord"};
    for (int i = 0; i < 5; i++) {
        if (sources[i]) retomarConexao(conexaoDaSaida(sources[i], getters[i], ports[i]));
    }
}

static void retomarConexoesDeGravacao(OBSBridgeContext *ctx) {
    for (id recordInput in ctx.recordInputs) retomarConexao(getObject(recordInput, "connection"));
}

static void resumeContextConnections(OBSBridgeContext *ctx) {
    Class connectionClass = objc_getClass("BWNodeConnection");
    if (!connectionClass || !hasABI(connectionClass, "resumeForEventsOnly:", "v20@0:8B16")) return;
    retomarConexoesDasFontes(ctx);
    retomarConexoesDeGravacao(ctx);
}

static BOOL prontoParaIniciar(OBSBridgeContext *ctx, id graph) {
    if (!leaseValid() || !ctx.videoConnected) return NO;
    BOOL cameraGraph = [getObject(graph, "applicationID") isEqual:kCameraApp];
    return !cameraGraph || (ctx.stillConnected && ctx.metadataConnected);
}

BOOL suppressedPhysicalStart(id node, SEL selector, void *error) {
    if (fisicoDevolvido(node))
        return g_originalPhysicalStart ? g_originalPhysicalStart(node, selector, error) : NO;
    [g_lock lock];
    OBSBridgeContext *ctx = g_contexts[chaveDe(node)];
    id graph = getObject(node, "graph");
    BOOL mapped = ctx != nil || grafoRedirecionado(graph);
    BOOL ready = mapped && prontoParaIniciar(ctx, graph);
    if (mapped) g_suppressedStarts++;
    [g_lock unlock];
    if (mapped) return ready;
    return g_originalPhysicalStart ? g_originalPhysicalStart(node, selector, error) : NO;
}

BOOL suppressedPhysicalStop(id node, SEL selector, void *error) {
    [g_lock lock];
    BOOL mapped = noMapeado(node, getObject(node, "graph")) && !fisicoDevolvido(node);
    [g_lock unlock];
    if (mapped) return YES;
    return g_originalPhysicalStop ? g_originalPhysicalStop(node, selector, error) : NO;
}

int32_t suppressedPhysicalPools(id node, SEL selector, id source) {
    BOOL mapped = fisicoNoMapa(node);
    [g_lock lock];
    BOOL active = leaseValid();
    [g_lock unlock];
    if (mapped && active) return 0;
    return g_originalPhysicalPools ? g_originalPhysicalPools(node, selector, source) : -12780;
}

static NSArray<OBSBridgeContext *> *contextosDoGrafo(id graph) {
    [g_lock lock];
    NSArray<OBSBridgeContext *> *all = [g_contexts.allValues copy];
    [g_lock unlock];
    NSMutableArray<OBSBridgeContext *> *fromGraph = [NSMutableArray array];
    for (OBSBridgeContext *ctx in all) {
        if (ctx.graph == graph) [fromGraph addObject:ctx];
    }
    return fromGraph;
}

static BOOL contarInicioDoGrafo(id graph) {
    [g_lock lock];
    BOOL mapped = grafoRedirecionado(graph);
    if (mapped) g_graphStarts++;
    [g_lock unlock];
    return mapped;
}

static void contarFalhaDeInicio(void) {
    [g_lock lock];
    g_graphStartFailures++;
    [g_lock unlock];
}

static void iniciarNosAdiados(id graph) {
    if (g_originalDeferredStart)
        g_originalDeferredStart(graph, sel_registerName("startDeferredSourceNodesIfNeeded"));
    if (g_originalDeferredPrepare)
        g_originalDeferredPrepare(graph, sel_registerName(
            "startDeferredNodePrepareIfNeededWithCompletionHandler:"), nil);
}

static void ligarProdutoresDoGrafo(id graph) {
    for (OBSBridgeContext *ctx in contextosDoGrafo(graph)) startProducer(ctx);
}

static void retomarConexoesDoGrafo(id graph) {
    for (OBSBridgeContext *ctx in contextosDoGrafo(graph)) resumeContextConnections(ctx);
}

BOOL bridgeGraphStart(id graph, SEL selector, void *error) {
    if (!g_originalGraphStart) return NO;
    BOOL mapped = contarInicioDoGrafo(graph);
    if (mapped) retomarConexoesDoGrafo(graph);
    BOOL started = g_originalGraphStart(graph, selector, error);
    if (!started) {
        if (mapped) contarFalhaDeInicio();
        return NO;
    }
    if (mapped) iniciarNosAdiados(graph);
    ligarProdutoresDoGrafo(graph);
    return started;
}

static void registrarExcecaoDoCommit(id graph, NSException *exception, id *error) {
    NSString *reason = [NSString stringWithFormat:@"%@: %@", exception.name, exception.reason ?: @""];
    NSLog(@"OBSGraphBridge: commit %@", reason);
    [g_lock lock];
    marcarFalhaDoGrafo(graph);
    g_lastCommitError = reason;
    [g_lock unlock];
    if (error) *error = [NSError errorWithDomain:@"com.aquiles.obsgraphbridge" code:1
        userInfo:@{NSLocalizedDescriptionKey:reason}];
}

static NSString *descricaoDaFalhaDoCommit(id *error) {
    if (error && *error) return [*error description];
    return g_lastCommitError.length ? g_lastCommitError : @"commit returned NO without error";
}

static void contarCommit(BOOL committed, id *error) {
    [g_lock lock];
    g_graphCommits++;
    if (!committed) {
        g_graphCommitFailures++;
        NSString *description = descricaoDaFalhaDoCommit(error);
        g_lastCommitError = [[description substringToIndex:MIN(description.length, 600)] copy];
    }
    [g_lock unlock];
}

BOOL bridgeGraphCommit(id graph, SEL selector, long long configurationID, id *error) {
    if (!g_originalGraphCommit) return NO;
    [g_lock lock];
    BOOL mapped = grafoRedirecionado(graph);
    BOOL tocado = mapped || [g_grafosEsquecidos containsObject:chaveDe(graph)];
    [g_lock unlock];
    BOOL committed = NO;
    @try {
        committed = g_originalGraphCommit(graph, selector, configurationID, error);
    } @catch (NSException *exception) {
        if (!tocado) @throw;
        registrarExcecaoDoCommit(graph, exception, error);
    }
    if (mapped) contarCommit(committed, error);
    return committed;
}

void bridgeInitialSemaphore(id node, SEL selector, int32_t capacity) {
    id graph = getObject(node, "graph");
    [g_lock lock];
    BOOL mapped = grafoRedirecionado(graph);
    if (mapped && capacity == 0) { capacity = 1; g_minimumBufferBudgets++; }
    [g_lock unlock];
    g_originalInitialSemaphore(node, selector, capacity);
}

void bridgeDeferredStartHook(id graph, SEL selector) {
    g_originalDeferredStart(graph, selector);
}

void bridgeDeferredPrepareHook(id graph, SEL selector, id handler) {
    g_originalDeferredPrepare(graph, selector, handler);
}

static void pararContexto(OBSBridgeContext *ctx) {
    ctx.running = NO;
    if (ctx.timer) { dispatch_source_cancel(ctx.timer); ctx.timer = nil; }
    [ctx.networkSession invalidateAndCancel];
}

static NSArray<NSValue *> *pararContextosDoGrafo(id graph) {
    NSMutableArray<NSValue *> *keys = [NSMutableArray array];
    for (NSValue *key in g_contexts) {
        OBSBridgeContext *ctx = g_contexts[key];
        if (ctx.graph != graph) continue;
        pararContexto(ctx);
        [keys addObject:key];
    }
    return keys;
}

static void registrarExcecaoDaParada(NSException *exception) {
    [g_lock lock];
    g_lastCommitError = [NSString stringWithFormat:@"graphStop %@: %@", exception.name, exception.reason ?: @""];
    [g_lock unlock];
}

static void contarGrafoSolto(void) {
    [g_lock lock];
    g_graphsReleased++;
    [g_lock unlock];
}

static BOOL pararGrafo(id graph, SEL selector, void *error, BOOL mapped) {
    if (!g_originalGraphStop) return NO;
    BOOL stopped = NO;
    @try {
        stopped = g_originalGraphStop(graph, selector, error);
    } @catch (NSException *exception) {
        if (!mapped) @throw;
        registrarExcecaoDaParada(exception);
    }
    if (mapped && stopped) contarGrafoSolto();
    return stopped;
}

static void lembrarGrafoEsquecido(id graph) {
    if (!g_grafosEsquecidos) g_grafosEsquecidos = [NSMutableOrderedSet new];
    [g_grafosEsquecidos removeObject:chaveDe(graph)];
    [g_grafosEsquecidos addObject:chaveDe(graph)];
    if (g_grafosEsquecidos.count > kLimiteDeGrafosEsquecidos) [g_grafosEsquecidos removeObjectAtIndex:0];
}

BOOL grafoJaEsquecido(id graph) {
    [g_lock lock];
    BOOL esquecido = [g_grafosEsquecidos containsObject:chaveDe(graph)];
    [g_lock unlock];
    return esquecido;
}

static void esquecerGrafo(id graph, NSArray<NSValue *> *keys) {
    [g_lock lock];
    for (NSValue *key in keys) [g_contexts removeObjectForKey:key];
    if (grafoRedirecionado(graph)) lembrarGrafoEsquecido(graph);
    [g_redirectedGraphs removeObject:chaveDe(graph)];
    soltarFalhaDoGrafo(graph);
    [g_lock unlock];
    esquecerFisicosDevolvidos(graph);
}

BOOL bridgeGraphStop(id graph, SEL selector, void *error) {
    [g_lock lock];
    BOOL mapped = grafoRedirecionado(graph);
    if (mapped) g_graphStops++;
    NSArray<NSValue *> *keys = pararContextosDoGrafo(graph);
    [g_lock unlock];
    BOOL stopped = pararGrafo(graph, selector, error, mapped);
    esquecerGrafo(graph, keys);
    return stopped;
}
