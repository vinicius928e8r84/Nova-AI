#import <Foundation/Foundation.h>
#include "ciclo_do_grafo_falsos.h"

static int falhas = 0;

static void conferir(NSString *nome, BOOL obtido) {
    printf("%s %s\n", obtido ? "ok" : "FALHOU", nome.UTF8String);
    if (!obtido) falhas++;
}

static BOOL diarioIgual(NSArray<NSString *> *esperado) {
    return [diario isEqualToArray:esperado];
}

static id relogioOriginal(id no, SEL seletor) {
    [diario addObject:@"relogio"];
    return @"relogio-original";
}

static BOOL inicioFisicoOriginal(id no, SEL seletor, void *erro) {
    [diario addObject:@"inicio-fisico"];
    return YES;
}

static BOOL paradaFisicaOriginal(id no, SEL seletor, void *erro) {
    [diario addObject:@"parada-fisica"];
    return NO;
}

static BOOL poolsOriginal(id no, SEL seletor, id fonte) {
    [diario addObject:@"pools"];
    return YES;
}

static void semaforoOriginal(id no, SEL seletor, int32_t capacidade) {
    [diario addObject:[NSString stringWithFormat:@"semaforo:%d", capacidade]];
}

static BOOL resultadoDoInicio = YES;

static BOOL inicioOriginal(id grafo, SEL seletor, void *erro) {
    NSUInteger emExecucao = 0;
    for (OBSBridgeContext *contexto in g_contexts.allValues) if (contexto.running) emExecucao++;
    [diario addObject:[NSString stringWithFormat:@"inicio:emExecucao=%lu", (unsigned long)emExecucao]];
    return resultadoDoInicio;
}

static void adiadoInicio(id grafo, SEL seletor) {
    [diario addObject:NSStringFromSelector(seletor)];
}

static void adiadoPreparo(id grafo, SEL seletor, id manipulador) {
    [diario addObject:NSStringFromSelector(seletor)];
}

static BOOL resultadoDaParada;
static BOOL paradaLanca;

static BOOL paradaOriginal(id grafo, SEL seletor, void *erro) {
    [diario addObject:@"parada"];
    if (paradaLanca)
        @throw [NSException exceptionWithName:@"NomeFalso" reason:@"razao falsa" userInfo:nil];
    return resultadoDaParada;
}

typedef enum { CommitCerto, CommitFalha, CommitFalhaComErro, CommitExcecao } ModoDoCommit;
static ModoDoCommit modoDoCommit;

static BOOL commitOriginal(id grafo, SEL seletor, long long configuracao, id *erro) {
    [diario addObject:[NSString stringWithFormat:@"commit:%lld", configuracao]];
    if (modoDoCommit == CommitExcecao)
        @throw [NSException exceptionWithName:@"NomeFalso" reason:@"razao falsa" userInfo:nil];
    if (modoDoCommit == CommitFalhaComErro && erro)
        *erro = [NSError errorWithDomain:@"dominio.falso" code:3
            userInfo:@{NSLocalizedDescriptionKey:[@"" stringByPaddingToLength:700 withString:@"x" startingAtIndex:0]}];
    return modoDoCommit == CommitCerto;
}

static void instalarOriginaisDoGrafo(void) {
    g_originalGraphStart = inicioOriginal;
    g_originalDeferredStart = adiadoInicio;
    g_originalDeferredPrepare = adiadoPreparo;
    g_originalGraphStop = paradaOriginal;
    resultadoDaParada = NO;
    paradaLanca = NO;
}

static void completarContexto(OBSBridgeContext *contexto, NSArray *entradas) {
    contexto.videoSource = [FonteFalsa new];
    contexto.stillSource = [FonteFalsa new];
    contexto.metadataSource = [FonteFalsa new];
    contexto.recordSource = [FonteFalsa new];
    contexto.recordInputs = entradas;
}

static NSArray *entradasDeGravacao(void) {
    return @[comConexao(@"entrada1"), comConexao(@"entrada2")];
}

static void relogio(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    conferir(@"relógio: fora do mapa e sem original devolve nulo", physicalClockOverride(no, @selector(graph)) == nil);
    g_originalPhysicalClock = relogioOriginal;
    conferir(@"relógio: fora do mapa devolve o do original", [physicalClockOverride(no, @selector(graph)) isEqual:@"relogio-original"]);
    novoContexto(grafo, no);
    conferir(@"relógio: mapeado devolve o relógio do host", physicalClockOverride(no, @selector(graph)) == (__bridge id)CMClockGetHostTimeClock());
    conferir(@"relógio: mapeado não chama o original", diarioIgual(@[@"relogio"]));
}

static void inicioFisico(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    conferir(@"início físico: fora do mapa e sem original recusa", !suppressedPhysicalStart(no, @selector(graph), NULL));
    g_originalPhysicalStart = inicioFisicoOriginal;
    conferir(@"início físico: fora do mapa devolve o do original", suppressedPhysicalStart(no, @selector(graph), NULL));
    conferir(@"início físico: fora do mapa não conta", g_suppressedStarts == 0 && diarioIgual(@[@"inicio-fisico"]));
    OBSBridgeContext *contexto = novoContexto(grafo, no);
    conferir(@"início físico: mapeado com vídeo conectado aceita", suppressedPhysicalStart(no, @selector(graph), NULL));
    conferir(@"início físico: mapeado conta e não chama o original", g_suppressedStarts == 1 && diario.count == 1);
    g_enabled = NO;
    conferir(@"início físico: mapeado sem concessão recusa", !suppressedPhysicalStart(no, @selector(graph), NULL));
    g_enabled = YES;
    contexto.videoConnected = NO;
    conferir(@"início físico: mapeado sem vídeo conectado recusa", !suppressedPhysicalStart(no, @selector(graph), NULL));
    conferir(@"início físico: recusas também contam", g_suppressedStarts == 3);
}

static void inicioFisicoDaCamera(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(kCameraApp);
    NoFalso *no = novoNo(grafo);
    OBSBridgeContext *contexto = novoContexto(grafo, no);
    conferir(@"início físico da Câmera: só vídeo recusa", !suppressedPhysicalStart(no, @selector(graph), NULL));
    contexto.stillConnected = YES;
    conferir(@"início físico da Câmera: vídeo e foto recusa", !suppressedPhysicalStart(no, @selector(graph), NULL));
    contexto.metadataConnected = YES;
    conferir(@"início físico da Câmera: vídeo, foto e metadados aceita", suppressedPhysicalStart(no, @selector(graph), NULL));
}

static void inicioFisicoSoPeloGrafo(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    redirecionar(grafo);
    conferir(@"início físico: grafo redirecionado sem contexto recusa", !suppressedPhysicalStart(no, @selector(graph), NULL));
    conferir(@"início físico: grafo redirecionado sem contexto conta", g_suppressedStarts == 1);
}

static void fisicoDevolvidoSegueOOriginal(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    novoContexto(grafo, no);
    redirecionar(grafo);
    g_fisicosDevolvidos = [NSMutableDictionary dictionaryWithObject:chaveDe(grafo) forKey:chaveDe(no)];
    g_originalPhysicalStart = inicioFisicoOriginal;
    g_originalPhysicalStop = paradaFisicaOriginal;
    g_originalPhysicalPools = poolsOriginal;
    g_originalPhysicalClock = relogioOriginal;
    conferir(@"físico devolvido: o início chama o original", suppressedPhysicalStart(no, @selector(graph), NULL) && g_suppressedStarts == 0);
    suppressedPhysicalStop(no, @selector(graph), NULL);
    conferir(@"físico devolvido: os pools chamam o original", suppressedPhysicalPools(no, @selector(graph), nil) == 1);
    conferir(@"físico devolvido: o relógio é o do original", [physicalClockOverride(no, @selector(graph)) isEqual:@"relogio-original"]);
    conferir(@"físico devolvido: início, parada, pools e relógio passam ao original",
        diarioIgual(@[@"inicio-fisico", @"parada-fisica", @"pools", @"relogio"]));
}

static void paradaFisica(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    conferir(@"parada física: fora do mapa e sem original recusa", !suppressedPhysicalStop(no, @selector(graph), NULL));
    g_originalPhysicalStop = paradaFisicaOriginal;
    conferir(@"parada física: fora do mapa devolve o do original", !suppressedPhysicalStop(no, @selector(graph), NULL) && diarioIgual(@[@"parada-fisica"]));
    novoContexto(grafo, no);
    conferir(@"parada física: mapeado pelo contexto aceita sem o original", suppressedPhysicalStop(no, @selector(graph), NULL) && diario.count == 1);
    [g_contexts removeAllObjects];
    redirecionar(grafo);
    conferir(@"parada física: mapeado pelo grafo aceita sem o original", suppressedPhysicalStop(no, @selector(graph), NULL) && diario.count == 1);
}

static void pools(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    conferir(@"pools: fora do mapa e sem original devolve -12780", suppressedPhysicalPools(no, @selector(graph), nil) == -12780);
    g_originalPhysicalPools = poolsOriginal;
    conferir(@"pools: fora do mapa devolve o do original", suppressedPhysicalPools(no, @selector(graph), nil) == 1 && diarioIgual(@[@"pools"]));
    novoContexto(grafo, no);
    conferir(@"pools: mapeado com concessão devolve 0 sem o original", suppressedPhysicalPools(no, @selector(graph), nil) == 0 && diario.count == 1);
    g_enabled = NO;
    conferir(@"pools: mapeado sem concessão devolve o do original", suppressedPhysicalPools(no, @selector(graph), nil) == 1 && diario.count == 2);
    g_originalPhysicalPools = NULL;
    conferir(@"pools: mapeado sem concessão e sem original devolve -12780", suppressedPhysicalPools(no, @selector(graph), nil) == -12780);
}

static void semaforo(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    g_originalInitialSemaphore = semaforoOriginal;
    bridgeInitialSemaphore(no, @selector(graph), 0);
    conferir(@"semáforo: fora do mapa mantém 0", diarioIgual(@[@"semaforo:0"]) && g_minimumBufferBudgets == 0);
    redirecionar(grafo);
    bridgeInitialSemaphore(no, @selector(graph), 0);
    conferir(@"semáforo: mapeado troca 0 por 1 e conta", diarioIgual(@[@"semaforo:0", @"semaforo:1"]) && g_minimumBufferBudgets == 1);
    bridgeInitialSemaphore(no, @selector(graph), 4);
    conferir(@"semáforo: mapeado mantém 4 e não conta", diarioIgual(@[@"semaforo:0", @"semaforo:1", @"semaforo:4"]) && g_minimumBufferBudgets == 1);
}

static BOOL commitDe(GrafoFalso *grafo, ModoDoCommit modo, id *erro) {
    modoDoCommit = modo;
    return bridgeGraphCommit(grafo, @selector(graph), 7, erro);
}

static void commitSemOriginal(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    conferir(@"commit: sem original recusa", !commitDe(grafo, CommitCerto, NULL));
    conferir(@"commit: sem original não conta", g_graphCommits == 0 && diario.count == 0);
}

static void commitDoGrafoMapeado(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    g_originalGraphCommit = commitOriginal;
    id erro = nil;
    conferir(@"commit: mapeado e certo aceita", commitDe(grafo, CommitCerto, &erro) && diarioIgual(@[@"commit:7"]));
    conferir(@"commit: mapeado e certo conta uma vez, sem falha", g_graphCommits == 1 && g_graphCommitFailures == 0 && !g_faulted && g_lastCommitError == nil);
    conferir(@"commit: mapeado que devolve NO recusa", !commitDe(grafo, CommitFalha, &erro));
    conferir(@"commit: mapeado que devolve NO sem erro guarda o texto padrão", g_graphCommits == 2 && g_graphCommitFailures == 1 && [g_lastCommitError isEqual:@"commit returned NO without error"]);
    conferir(@"commit: falha sem erro não marca o grafo com defeito", !g_faulted);
}

static void commitComErro(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    g_originalGraphCommit = commitOriginal;
    id erro = nil;
    conferir(@"commit: mapeado que devolve NO com erro recusa", !commitDe(grafo, CommitFalhaComErro, &erro));
    conferir(@"commit: o erro do original vira o texto, cortado em 600", g_lastCommitError.length == 600 && [g_lastCommitError hasPrefix:@"Error Domain=dominio.falso Code=3"]);
    conferir(@"commit: a falha conta", g_graphCommits == 1 && g_graphCommitFailures == 1 && !g_faulted);
}

static void commitComExcecao(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    g_originalGraphCommit = commitOriginal;
    id erro = nil;
    conferir(@"commit: mapeado com exceção recusa", !commitDe(grafo, CommitExcecao, &erro));
    conferir(@"commit: a exceção marca o grafo com defeito", g_faulted && g_graphCommits == 1 && g_graphCommitFailures == 1);
    conferir(@"commit: a exceção vira erro com nome e razão", [[erro domain] isEqual:@"com.aquiles.obsgraphbridge"] && [erro code] == 1 && [[erro localizedDescription] isEqual:@"NomeFalso: razao falsa"]);
    conferir(@"commit: o texto do erro fica guardado", [g_lastCommitError containsString:@"NomeFalso: razao falsa"]);
    g_faulted = NO;
    conferir(@"commit: a exceção sem ponteiro de erro recusa", !commitDe(grafo, CommitExcecao, NULL));
    conferir(@"commit: sem ponteiro de erro guarda só a razão", [g_lastCommitError isEqual:@"NomeFalso: razao falsa"] && g_faulted);
}

static void commitComExcecaoEmGrafoTocado(void) {
    preparar();
    GrafoFalso *comFalha = novoGrafo(@"app.falso");
    g_originalGraphCommit = commitOriginal;
    id erro = nil;
    marcarFalhaDoGrafo(novoGrafo(@"app.falso"));
    NSException *relancada = nil;
    @try { commitDe(comFalha, CommitExcecao, &erro); } @catch (NSException *excecao) { relancada = excecao; }
    conferir(@"commit: falha de outro grafo não faz engolir a exceção de um grafo intocado", [relancada.name isEqual:@"NomeFalso"]);
    conferir(@"commit: exceção relançada de grafo intocado não guarda erro", erro == nil && g_graphCommits == 0);
    preparar();
    g_originalGraphCommit = commitOriginal;
    GrafoFalso *esquecido = novoGrafo(@"app.falso");
    g_grafosEsquecidos = [NSMutableOrderedSet orderedSetWithObject:chaveDe(esquecido)];
    conferir(@"commit: grafo esquecido recusa em vez de relançar", !commitDe(esquecido, CommitExcecao, NULL));
    conferir(@"commit: grafo esquecido marca falha", g_faulted);
}

static void commitComExcecaoEmGrafoIntocadoRelanca(void) {
    preparar();
    g_originalGraphCommit = commitOriginal;
    NSException *relancada = nil;
    @try { commitDe(novoGrafo(@"app.falso"), CommitExcecao, NULL); } @catch (NSException *excecao) { relancada = excecao; }
    conferir(@"commit: grafo intocado relança a exceção", [relancada.name isEqual:@"NomeFalso"]);
    conferir(@"commit: grafo intocado não marca falha", !g_faulted && g_lastCommitError == nil);
}

static void commitComExcecaoCuradoPeloGrafoSolto(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    GrafoFalso *outro = novoGrafo(@"outro.app");
    redirecionar(grafo);
    redirecionar(outro);
    g_originalGraphCommit = commitOriginal;
    commitDe(grafo, CommitExcecao, NULL);
    conferir(@"falha do commit: a exceção marca só o grafo que falhou", g_faulted && g_grafosComFalha.count == 1 && [g_grafosComFalha containsObject:chaveDe(grafo)]);
    conferir(@"falha do commit: com a marca ligada a concessão recusa", !leaseValid());
    bridgeGraphStop(outro, @selector(graph), NULL);
    conferir(@"falha do commit: soltar outro grafo mantém a marca", g_faulted && g_faultsCleared == 0 && !leaseValid());
    bridgeGraphStop(grafo, @selector(graph), NULL);
    conferir(@"falha do commit: soltar o grafo que falhou desliga a marca", !g_faulted && g_grafosComFalha.count == 0 && g_faultsCleared == 1);
    conferir(@"falha do commit: depois de soltar a concessão volta", leaseValid());
    redirecionar(grafo);
    conferir(@"falha do commit: um commit certo depois da cura não marca falha", commitDe(grafo, CommitCerto, NULL) && !g_faulted);
}

static void commitForaDoMapa(void) {
    preparar();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    g_originalGraphCommit = commitOriginal;
    conferir(@"commit: fora do mapa aceita sem contar", commitDe(grafo, CommitCerto, NULL) && g_graphCommits == 0);
    BOOL propagou = NO;
    @try { commitDe(grafo, CommitExcecao, NULL); }
    @catch (NSException *excecao) { propagou = [excecao.name isEqual:@"NomeFalso"]; }
    conferir(@"commit: fora do mapa propaga a exceção sem marcar defeito", propagou && !g_faulted && g_lastCommitError == nil);
}

static OBSBridgeContext *contextoCompletoDo(GrafoFalso *grafo) {
    OBSBridgeContext *contexto = novoContexto(grafo, novoNo(grafo));
    completarContexto(contexto, entradasDeGravacao());
    return contexto;
}

static void inicioDoGrafoMapeado(void) {
    preparar();
    instalarOriginaisDoGrafo();
    resultadoDoInicio = YES;
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    GrafoFalso *outro = novoGrafo(@"outro.app");
    redirecionar(grafo);
    OBSBridgeContext *contexto = contextoCompletoDo(grafo);
    OBSBridgeContext *vizinho = contextoCompletoDo(outro);
    conferir(@"início do grafo: devolve o resultado do original", bridgeGraphStart(grafo, @selector(graph), NULL));
    conferir(@"início do grafo: retoma as conexões antes, liga o produtor depois e chama os adiados", diarioIgual(@[
        @"retomada:OBSBridgeVideo:0", @"retomada:OBSBridgeStill:0", @"retomada:metadados:0", @"retomada:OBSBridgeRecord:0",
        @"retomada:entrada1:0", @"retomada:entrada2:0", @"inicio:emExecucao=0",
        @"startDeferredSourceNodesIfNeeded", @"startDeferredNodePrepareIfNeededWithCompletionHandler:"]));
    conferir(@"início do grafo: o contexto do grafo está em execução", contexto.running && contexto.timer != nil);
    conferir(@"início do grafo: o contexto de outro grafo não é tocado", !vizinho.running);
    conferir(@"início do grafo: conta o início e as seis conexões", g_graphStarts == 1 && g_graphStartFailures == 0 && g_connectionsResumed == 6);
    bridgeGraphStop(grafo, @selector(graph), NULL);
}

static void inicioDoGrafoSemConexoes(void) {
    preparar();
    instalarOriginaisDoGrafo();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    OBSBridgeContext *contexto = novoContexto(grafo, novoNo(grafo));
    contexto.videoSource = [FonteFalsa new];
    bridgeGraphStart(grafo, @selector(graph), NULL);
    conferir(@"início do grafo: só retoma as fontes que existem", g_connectionsResumed == 1 && [diario[0] isEqual:@"retomada:OBSBridgeVideo:0"] && diario.count == 4);
    bridgeGraphStop(grafo, @selector(graph), NULL);
}

static void inicioDoGrafoQueFalha(void) {
    preparar();
    instalarOriginaisDoGrafo();
    resultadoDoInicio = NO;
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    OBSBridgeContext *contexto = contextoCompletoDo(grafo);
    conferir(@"início do grafo: devolve NO quando o original falha", !bridgeGraphStart(grafo, @selector(graph), NULL));
    conferir(@"início do grafo: sem adiados nem produtor quando falha", diario.count == 7 && !contexto.running);
    conferir(@"início do grafo: conta a falha", g_graphStarts == 1 && g_graphStartFailures == 1);
    resultadoDoInicio = YES;
}

static void inicioDoGrafoForaDoMapa(void) {
    preparar();
    resultadoDoInicio = YES;
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    conferir(@"início do grafo: sem original recusa", !bridgeGraphStart(grafo, @selector(graph), NULL) && diario.count == 0);
    instalarOriginaisDoGrafo();
    conferir(@"início do grafo: fora do mapa devolve o original", bridgeGraphStart(grafo, @selector(graph), NULL));
    conferir(@"início do grafo: fora do mapa não conta nem chama os adiados", diarioIgual(@[@"inicio:emExecucao=0"]) && g_graphStarts == 0);
}

static OBSBridgeContext *iniciarGrafoCompleto(GrafoFalso *grafo) {
    redirecionar(grafo);
    OBSBridgeContext *contexto = contextoCompletoDo(grafo);
    contexto.stillConnected = YES;
    contexto.metadataConnected = YES;
    bridgeGraphStart(grafo, @selector(graph), NULL);
    return contexto;
}

static void paradaDoGrafoDaCamera(void) {
    preparar();
    instalarOriginaisDoGrafo();
    resultadoDoInicio = YES;
    GrafoFalso *camera = novoGrafo(kCameraApp);
    GrafoFalso *outro = novoGrafo(@"outro.app");
    OBSBridgeContext *daCamera = iniciarGrafoCompleto(camera);
    iniciarGrafoCompleto(outro);
    NSUInteger antes = g_contexts.count;
    diario = [NSMutableArray new];
    conferir(@"parada do grafo: o da Câmera chama o original e devolve o resultado dele", !bridgeGraphStop(camera, @selector(graph), NULL) && diarioIgual(@[@"parada"]));
    conferir(@"parada do grafo: tira só os contextos do grafo parado", antes == 2 && g_contexts.count == 1 && !redirecionado(camera) && redirecionado(outro));
    conferir(@"parada do grafo: conta a parada e nenhuma pulada", g_graphStops == 1 && g_graphStopsSkipped == 0);
    conferir(@"parada do grafo: o contexto parado não roda mais", !daCamera.running && daCamera.timer == nil);
    bridgeGraphStop(outro, @selector(graph), NULL);
}

static void prepararParada(BOOL resultado, BOOL lanca) {
    preparar();
    instalarOriginaisDoGrafo();
    resultadoDoInicio = YES;
    resultadoDaParada = resultado;
    paradaLanca = lanca;
}

static void paradaDoGrafoDeOutroAplicativo(void) {
    prepararParada(YES, NO);
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    OBSBridgeContext *contexto = iniciarGrafoCompleto(grafo);
    diario = [NSMutableArray new];
    conferir(@"parada do grafo: o de outro aplicativo chama o original e devolve o resultado dele", bridgeGraphStop(grafo, @selector(graph), NULL) && diarioIgual(@[@"parada"]));
    conferir(@"parada do grafo: o de outro aplicativo conta a parada e o grafo solto, nenhuma pulada", g_graphStops == 1 && g_graphsReleased == 1 && g_graphStopsSkipped == 0);
    conferir(@"parada do grafo: o de outro aplicativo some do mapa e do contexto", g_contexts.count == 0 && !redirecionado(grafo) && !contexto.running && contexto.timer == nil);
}

static void paradaDoGrafoQueRecusa(void) {
    prepararParada(NO, NO);
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    iniciarGrafoCompleto(grafo);
    conferir(@"parada do grafo: o original que recusa devolve NO", !bridgeGraphStop(grafo, @selector(graph), NULL));
    conferir(@"parada do grafo: o original que recusa não conta grafo solto, mas o grafo sai do mapa", g_graphStops == 1 && g_graphsReleased == 0 && !redirecionado(grafo) && g_contexts.count == 0);
    conferir(@"parada do grafo: o original que recusa deixa o grafo esquecido", grafoJaEsquecido(grafo));
}

static void paradaDoGrafoComExcecao(void) {
    prepararParada(YES, YES);
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    OBSBridgeContext *contexto = iniciarGrafoCompleto(grafo);
    conferir(@"parada do grafo: a exceção do original no grafo mapeado é engolida e devolve NO", !bridgeGraphStop(grafo, @selector(graph), NULL));
    conferir(@"parada do grafo: a exceção guarda o erro e não conta grafo solto", [g_lastCommitError isEqual:@"graphStop NomeFalso: razao falsa"] && g_graphsReleased == 0 && g_graphStops == 1);
    conferir(@"parada do grafo: a exceção ainda tira o grafo do mapa e o deixa esquecido", g_contexts.count == 0 && !redirecionado(grafo) && grafoJaEsquecido(grafo) && !contexto.running);
    GrafoFalso *foraDoMapa = novoGrafo(@"app.falso");
    NSException *relancada = nil;
    @try {
        bridgeGraphStop(foraDoMapa, @selector(graph), NULL);
    } @catch (NSException *excecao) {
        relancada = excecao;
    }
    conferir(@"parada do grafo: a exceção do original fora do mapa é relançada e nada é esquecido", [relancada.name isEqual:@"NomeFalso"] && !grafoJaEsquecido(foraDoMapa) && g_graphsReleased == 0);
}

static void paradaDoGrafoEsquecidoNoMapa(void) {
    prepararParada(YES, NO);
    GrafoFalso *camera = novoGrafo(kCameraApp);
    GrafoFalso *vivo = novoGrafo(@"outro.app");
    GrafoFalso *foraDoMapa = novoGrafo(@"app.falso");
    iniciarGrafoCompleto(camera);
    iniciarGrafoCompleto(vivo);
    conferir(@"esquecido: antes de parar nenhum grafo está esquecido", !grafoJaEsquecido(camera) && !grafoJaEsquecido(vivo));
    bridgeGraphStop(camera, @selector(graph), NULL);
    bridgeGraphStop(foraDoMapa, @selector(graph), NULL);
    conferir(@"esquecido: o grafo parado da Câmera fica esquecido e conta solto", grafoJaEsquecido(camera) && g_graphsReleased == 1);
    conferir(@"esquecido: o grafo vivo e o fora do mapa não ficam esquecidos", !grafoJaEsquecido(vivo) && !grafoJaEsquecido(foraDoMapa));
}

static void paradaDoGrafoLimitaOsEsquecidos(void) {
    prepararParada(YES, NO);
    NSMutableArray<GrafoFalso *> *grafos = [NSMutableArray array];
    for (int i = 0; i < 65; i++) {
        GrafoFalso *grafo = novoGrafo(@"app.falso");
        redirecionar(grafo);
        bridgeGraphStop(grafo, @selector(graph), NULL);
        [grafos addObject:grafo];
    }
    conferir(@"esquecido: guarda no máximo 64 grafos", g_grafosEsquecidos.count == 64);
    conferir(@"esquecido: o mais antigo sai e o mais novo fica", !grafoJaEsquecido(grafos.firstObject) && grafoJaEsquecido(grafos.lastObject));
    conferir(@"esquecido: todos os 65 foram soltos", g_graphsReleased == 65);
}

static void paradaDoGrafoForaDoMapa(void) {
    preparar();
    instalarOriginaisDoGrafo();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    GrafoFalso *redirecionadoNoMapa = novoGrafo(@"outro.app");
    redirecionar(redirecionadoNoMapa);
    OBSBridgeContext *contexto = contextoCompletoDo(redirecionadoNoMapa);
    conferir(@"parada do grafo: fora do mapa chama o original", !bridgeGraphStop(grafo, @selector(graph), NULL) && diarioIgual(@[@"parada"]));
    conferir(@"parada do grafo: fora do mapa não conta e não mexe nos outros", g_graphStops == 0 && g_graphStopsSkipped == 0 && g_contexts.count == 1 && redirecionado(redirecionadoNoMapa) && !contexto.running);
    g_originalGraphStop = NULL;
    conferir(@"parada do grafo: fora do mapa e sem original recusa", !bridgeGraphStop(grafo, @selector(graph), NULL));
}

static void paradaDoGrafoDaCameraSemOriginal(void) {
    preparar();
    GrafoFalso *camera = novoGrafo(kCameraApp);
    redirecionar(camera);
    conferir(@"parada do grafo: o da Câmera sem original recusa", !bridgeGraphStop(camera, @selector(graph), NULL));
    conferir(@"parada do grafo: o da Câmera sem original sai do mapa mesmo assim", !redirecionado(camera) && g_graphStops == 1);
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        relogio();
        inicioFisico();
        inicioFisicoDaCamera();
        inicioFisicoSoPeloGrafo();
        fisicoDevolvidoSegueOOriginal();
        paradaFisica();
        pools();
        semaforo();
        commitSemOriginal();
        commitDoGrafoMapeado();
        commitComErro();
        commitComExcecao();
        commitComExcecaoEmGrafoTocado();
        commitComExcecaoEmGrafoIntocadoRelanca();
        commitComExcecaoCuradoPeloGrafoSolto();
        commitForaDoMapa();
        inicioDoGrafoMapeado();
        inicioDoGrafoSemConexoes();
        inicioDoGrafoQueFalha();
        inicioDoGrafoForaDoMapa();
        paradaDoGrafoDaCamera();
        paradaDoGrafoDeOutroAplicativo();
        paradaDoGrafoQueRecusa();
        paradaDoGrafoComExcecao();
        paradaDoGrafoEsquecidoNoMapa();
        paradaDoGrafoLimitaOsEsquecidos();
        paradaDoGrafoForaDoMapa();
        paradaDoGrafoDaCameraSemOriginal();
    }
    aquietarProdutores();
    printf(falhas ? "CICLO DO GRAFO: %d FALHAS\n" : "CICLO DO GRAFO: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
