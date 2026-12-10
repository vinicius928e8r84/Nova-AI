#import "Ponte.h"

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

static NSMutableArray<NSString *> *diario;

@interface BWNodeConnection : NSObject
@property (nonatomic, copy) NSString *nome;
- (void)resumeForEventsOnly:(BOOL)apenasEventos;
@end

@implementation BWNodeConnection
- (void)resumeForEventsOnly:(BOOL)apenasEventos {
    [diario addObject:[NSString stringWithFormat:@"retomada:%@:%d", self.nome, apenasEventos]];
}
@end

@interface ComConexaoFalsa : NSObject
@property (nonatomic, strong) id connection;
@end

@implementation ComConexaoFalsa
@end

static ComConexaoFalsa *comConexao(NSString *nome) {
    BWNodeConnection *conexao = [BWNodeConnection new];
    conexao.nome = nome;
    ComConexaoFalsa *saida = [ComConexaoFalsa new];
    saida.connection = conexao;
    return saida;
}

@interface FonteFalsa : NSObject
- (id)outputForPortType:(id)porta;
- (id)output;
@end

@implementation FonteFalsa
- (id)outputForPortType:(id)porta {
    return comConexao(porta);
}
- (id)output {
    return comConexao(@"metadados");
}
@end

@interface NoFalso : NSObject
@property (nonatomic, strong) id graph;
@end

@implementation NoFalso
@end

@interface GrafoFalso : NSObject
@property (nonatomic, copy) NSString *applicationID;
@end

@implementation GrafoFalso
@end

static NSMutableArray *retidos;

static NSValue *chaveDe(id objeto) {
    return [NSValue valueWithPointer:(__bridge const void *)objeto];
}

static GrafoFalso *novoGrafo(NSString *aplicativo) {
    GrafoFalso *grafo = [GrafoFalso new];
    grafo.applicationID = aplicativo;
    [retidos addObject:grafo];
    return grafo;
}

static NoFalso *novoNo(id grafo) {
    NoFalso *no = [NoFalso new];
    no.graph = grafo;
    [retidos addObject:no];
    return no;
}

static NSMutableArray<OBSBridgeContext *> *contextosCriados;

static void aquietarProdutores(void) {
    for (OBSBridgeContext *contexto in contextosCriados) {
        if (contexto.timer) dispatch_source_cancel(contexto.timer);
        if (contexto.worker) dispatch_sync(contexto.worker, ^{});
        if (contexto.buscador) dispatch_sync(contexto.buscador, ^{});
        if (contexto.fotografo) dispatch_sync(contexto.fotografo, ^{});
    }
    contextosCriados = [NSMutableArray new];
}

static OBSBridgeContext *novoContexto(id grafo, id no) {
    OBSBridgeContext *contexto = [OBSBridgeContext new];
    [contextosCriados addObject:contexto];
    contexto.graph = grafo;
    contexto.videoConnected = YES;
    g_contexts[chaveDe(no)] = contexto;
    return contexto;
}

static void redirecionar(id grafo) {
    [g_redirectedGraphs addObject:chaveDe(grafo)];
}

static BOOL redirecionado(id grafo) {
    return [g_redirectedGraphs containsObject:chaveDe(grafo)];
}

static void preparar(void) {
    aquietarProdutores();
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_redirectedGraphs = [NSMutableSet new];
    g_enabled = YES;
    g_continuous = YES;
    g_frameRate = 30;
    g_faulted = NO;
    g_grafosComFalha = [NSMutableSet new];
    g_faultsCleared = 0;
    g_lastCommitError = nil;
    g_suppressedStarts = g_graphStarts = g_graphStartFailures = g_graphStops = 0;
    g_graphCommits = g_graphCommitFailures = g_connectionsResumed = 0;
    g_graphStopsSkipped = g_minimumBufferBudgets = g_graphsReleased = 0;
    g_grafosEsquecidos = nil;
    g_fisicosDevolvidos = nil;
    g_originalPhysicalStart = NULL;
    g_originalPhysicalStop = NULL;
    g_originalPhysicalPools = NULL;
    g_originalPhysicalClock = NULL;
    g_originalInitialSemaphore = NULL;
    g_originalGraphStart = NULL;
    g_originalDeferredStart = NULL;
    g_originalDeferredPrepare = NULL;
    g_originalGraphStop = NULL;
    g_originalGraphCommit = NULL;
    diario = [NSMutableArray new];
    retidos = [NSMutableArray new];
}
