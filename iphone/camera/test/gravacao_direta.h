@interface FalsoGrafoSemConexoes : NSObject {
    NSMutableArray *_nodes;
    NSMutableArray *_sourceNodes;
}
@end

@implementation FalsoGrafoSemConexoes
- (instancetype)init {
    self = [super init];
    _nodes = [NSMutableArray array];
    _sourceNodes = [NSMutableArray array];
    return self;
}
- (id)applicationID { return @"teste.camera"; }
- (BOOL)addNode:(id)no error:(id *)erro {
    [_nodes addObject:no];
    return YES;
}
@end

@interface FalsoGrafoQueRecusaOFunil : FalsoGrafo
@end

@implementation FalsoGrafoQueRecusaOFunil
- (BOOL)addNode:(id)no error:(id *)erro {
    return ![NSStringFromClass([no class]) isEqual:@"BWFunnelNode"] && [super addNode:no error:erro];
}
@end

static Cena *cenaDeGravacaoDiretaNoGrafo(FalsoGrafo *grafo, FalsoFisico **fisico) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena comSaida:@"saida do sensor" entrada:novaEntrada([objc_getClass("BWVideoCompressorNode") new])];
    if (grafo) cena.grafo = grafo;
    *fisico = fisicoLigadoPeloVideo(cena.grafo, nil, nil);
    [chamadasAoOriginal removeAllObjects];
    [nosCriados removeAllObjects];
    g_directRecording = YES;
    return cena;
}

static Cena *cenaDeGravacaoDireta(FalsoFisico **fisico) {
    return cenaDeGravacaoDiretaNoGrafo(nil, fisico);
}

static void gravacaoDiretaLigaNaOrdem(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    conferir(@"gravação direta: liga", [cena ligar], YES);
    conferir(@"gravação direta: chama o original três vezes", chamadasAoOriginal.count == 3, YES);
    conferir(@"gravação direta: liga o sensor à primeira entrada do funil", chamadaDoOriginal(0, cena.grafo, cena.saida, @"entrada0"), YES);
    conferir(@"gravação direta: liga a fonte de gravação à segunda entrada", chamadaDoOriginal(1, cena.grafo, @"saida:OBSBridgeRecord", @"entrada1"), YES);
    conferir(@"gravação direta: liga o funil ao compressor", chamadaDoOriginal(2, cena.grafo, @"saida:funil", cena.entrada), YES);
}

static void gravacaoDiretaCriaOsNos(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    [cena ligar];
    NSDictionary *funil = noCriadoNaPosicao(1);
    conferir(@"gravação direta: cria dois nós", nosCriados.count == 2, YES);
    conferir(@"gravação direta: cria a fonte de 1920x1080 em faixa de vídeo",
        fonteCriadaNaPosicao(0, @"OBSBridgeRecord", atributosDoVideo(1920, 1080, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)), YES);
    conferir(@"gravação direta: cria o funil", [funil[@"classe"] isEqual:@"BWFunnelNode"], YES);
    conferir(@"gravação direta: cria o funil de duas entradas", [funil[@"entradas"] isEqual:@2], YES);
    conferir(@"gravação direta: cria o funil de vídeo", [funil[@"tipo"] isEqual:@(kCMMediaType_Video)], YES);
    conferir(@"gravação direta: põe a fonte e o funil no grafo", cena.grafo.nos.count == 3, YES);
}

static void gravacaoDiretaGuardaNoContexto(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    [cena ligar];
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"gravação direta: guarda a fonte", contexto.recordSource != nil, YES);
    conferir(@"gravação direta: guarda o funil", [NSStringFromClass([contexto.recordFunnel class]) isEqual:@"BWFunnelNode"], YES);
    conferir(@"gravação direta: guarda as entradas", [contexto.recordInputs isEqual:@[@"entrada0", @"entrada1", cena.entrada]], YES);
    conferir(@"gravação direta: conta a conexão", g_recordConnections == 1, YES);
    conferir(@"gravação direta: conta o redirecionamento", g_redirected == 1, YES);
    conferir(@"gravação direta: não marca falha", g_faulted, NO);
}

static void gravacaoDiretaSoUmaVez(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    [cena ligar];
    conferir(@"gravação direta: segunda ligação repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: segunda ligação liga o sensor ao compressor", chamadaDoOriginal(3, cena.grafo, cena.saida, cena.entrada), YES);
    conferir(@"gravação direta: segunda ligação não conta a conexão", g_recordConnections == 1, YES);
}

static Cena *cenaDeGravacaoDiretaComConexoes(FalsoFisico **fisico) {
    Cena *cena = cenaDeGravacaoDireta(fisico);
    entradasDoFunil = @[novaEntrada(nil), novaEntrada(nil)];
    registraConexoes = YES;
    return cena;
}

static BOOL grafoSoComOVideo(FalsoGrafo *grafo, FalsoFisico *fisico) {
    id video = contextoDe(fisico).videoSource;
    return grafo.nos.count == 1 && grafo.nos[0] == video && grafo.fontes.count == 1 && grafo.fontes[0] == video;
}

static BOOL entradasDoFunilSoltas(void) {
    for (FalsaEntrada *entrada in entradasDoFunil) if (entrada.connection) return NO;
    return YES;
}

static BOOL soOCompressorLigado(Cena *cena) {
    FalsaConexao *conexao = [cena.entrada connection];
    return cena.grafo.conexoes.count == 1 && cena.grafo.conexoes[0] == conexao && conexao.soltas == 0;
}

static NSString *rotuloDaFalha(NSString *modo, NSUInteger ligacao, NSString *texto) {
    return [NSString stringWithFormat:@"gravação direta: se a ligação %lu %@, %@", (unsigned long)ligacao, modo, texto];
}

static void conferirLimpezaDaGravacao(Cena *cena, FalsoFisico *fisico, NSString *modo, NSUInteger ligacao) {
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(rotuloDaFalha(modo, ligacao, @"liga o sensor no compressor por último"),
        chamadasAoOriginal.count == ligacao + 1 && chamadaDoOriginal(ligacao, cena.grafo, cena.saida, cena.entrada), YES);
    conferir(rotuloDaFalha(modo, ligacao, @"tira a fonte e o funil do grafo"), grafoSoComOVideo(cena.grafo, fisico), YES);
    conferir(rotuloDaFalha(modo, ligacao, @"solta as entradas do funil já ligadas"), entradasDoFunilSoltas(), YES);
    conferir(rotuloDaFalha(modo, ligacao, @"só fica a ligação do sensor ao compressor"), soOCompressorLigado(cena), YES);
    conferir(rotuloDaFalha(modo, ligacao, @"esquece a fonte, o funil e as entradas"),
        !contexto.recordSource && !contexto.recordFunnel && !contexto.recordInputs, YES);
    conferir(rotuloDaFalha(modo, ligacao, @"não conta a conexão"), g_recordConnections == 0, YES);
}

static void gravacaoDiretaComRecusaNaLigacao(NSUInteger ligacao) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDiretaComConexoes(&fisico);
    recusaNaChamada = ligacao;
    conferir(rotuloDaFalha(@"é recusada", ligacao, @"devolve o sim do caminho real"), [cena ligar], YES);
    conferirLimpezaDaGravacao(cena, fisico, @"é recusada", ligacao);
}

static void gravacaoDiretaComExcecaoNaLigacao(NSUInteger ligacao) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDiretaComConexoes(&fisico);
    lancaNaChamada = ligacao;
    NSString *lancada = nil;
    @try { [cena ligar]; } @catch (NSException *excecao) { lancada = excecao.name; }
    conferir(rotuloDaFalha(@"lança", ligacao, @"relança a exceção"), [lancada isEqual:@"ExcecaoDeTeste"], YES);
    conferirLimpezaDaGravacao(cena, fisico, @"lança", ligacao);
}

static void gravacaoDiretaComOriginalQueSempreRecusa(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDiretaComConexoes(&fisico);
    retornoDoOriginal = NO;
    conferir(@"gravação direta: original que sempre recusa devolve o não do caminho real", [cena ligar], NO);
    conferir(@"gravação direta: original que sempre recusa tenta o sensor no compressor",
        chamadasAoOriginal.count == 2 && chamadaDoOriginal(1, cena.grafo, cena.saida, cena.entrada), YES);
    conferir(@"gravação direta: original que sempre recusa tira a fonte e o funil do grafo", grafoSoComOVideo(cena.grafo, fisico), YES);
    conferir(@"gravação direta: original que sempre recusa não conta", g_recordConnections == 0, YES);
}

static void gravacaoDiretaEmGrafoSemAsListas(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = (FalsoGrafo *)[FalsoGrafoSemConexoes new];
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    Cena *cena = [Cena comSaida:@"saida do sensor" entrada:novaEntrada([objc_getClass("BWVideoCompressorNode") new])];
    cena.grafo = grafo;
    [chamadasAoOriginal removeAllObjects];
    [nosCriados removeAllObjects];
    g_directRecording = YES;
    conferir(@"gravação direta: grafo sem a lista de conexões repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: grafo sem a lista de conexões não cria nó", nosCriados.count == 0, YES);
    conferir(@"gravação direta: grafo sem a lista de conexões liga o sensor ao compressor",
        chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: grafo sem a lista de conexões não guarda a fonte", contextoDe(fisico).recordSource == nil, YES);
}

static void gravacaoDiretaSemContextoMestre(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena comSaida:@"saida do sensor" entrada:novaEntrada([objc_getClass("BWVideoCompressorNode") new])];
    [g_redirectedGraphs addObject:chaveDe(cena.grafo)];
    g_directRecording = YES;
    conferir(@"gravação direta: sem contexto mestre do grafo repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: sem contexto mestre não cria nada", nosCriados.count == 0, YES);
    conferir(@"gravação direta: sem contexto mestre liga o sensor ao compressor", [cena chamouOriginalNaPosicao:0], YES);
}

static void gravacaoDiretaComGrafoQueNaoAceita(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    cena.grafo.aceitaNos = NO;
    conferir(@"gravação direta: fonte que o grafo não aceita repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: fonte que o grafo não aceita liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: fonte que o grafo não aceita não fica guardada", contextoDe(fisico).recordSource == nil, YES);
}

static void gravacaoDiretaComFunilInvalido(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    entradasDoFunil = @[@"entrada0"];
    conferir(@"gravação direta: funil com uma entrada repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: funil com uma entrada liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: funil com uma entrada não fica guardado", contextoDe(fisico).recordFunnel == nil, YES);
    conferir(@"gravação direta: funil com uma entrada tira a fonte e o funil do grafo", grafoSoComOVideo(cena.grafo, fisico), YES);
    cena = cenaDeGravacaoDireta(&fisico);
    entradasDoFunil = (NSArray *)@"não é lista";
    conferir(@"gravação direta: funil sem lista de entradas repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: funil sem lista de entradas tira a fonte e o funil do grafo", grafoSoComOVideo(cena.grafo, fisico), YES);
}

static void gravacaoDiretaComFunilQueOGrafoRecusa(void) {
    FalsoGrafo *grafo = [FalsoGrafoQueRecusaOFunil new];
    grafo.applicationID = @"teste.camera";
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDiretaNoGrafo(grafo, &fisico);
    conferir(@"gravação direta: funil que o grafo recusa repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: funil que o grafo recusa liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: funil que o grafo recusa tira a fonte do grafo", grafoSoComOVideo(grafo, fisico), YES);
    conferir(@"gravação direta: funil que o grafo recusa não guarda a fonte", contextoDe(fisico).recordSource == nil, YES);
}

static void instalarDetachDaConexao(const char *abi, id bloco) {
    Class antiga = objc_getClass("BWNodeConnection");
    if (antiga) objc_disposeClassPair(antiga);
    definirMetodo("BWNodeConnection", "detach", abi, bloco);
}

static void gravacaoDiretaComDetachDeAssinaturaDiferente(void) {
    instalarDetachDaConexao("v16@0:8", ^(id esse) {});
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    conferir(@"gravação direta: detach com assinatura diferente repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: detach com assinatura diferente liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: detach com assinatura diferente não cria nó", nosCriados.count == 0, YES);
    conferir(@"gravação direta: detach com assinatura diferente não guarda a fonte", contextoDe(fisico).recordSource == nil, YES);
    instalarDetachDaConexao(abiDoDetach, ^BOOL(id esse) { return YES; });
}

static void gravacaoDiretaComFunilDeAssinaturaDiferente(void) {
    objc_disposeClassPair(objc_getClass("BWFunnelNode"));
    instalarFunil("@24@0:8i16i20");
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    conferir(@"gravação direta: funil com assinatura diferente repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: funil com assinatura diferente liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: funil com assinatura diferente tira a fonte do grafo", grafoSoComOVideo(cena.grafo, fisico), YES);
    conferir(@"gravação direta: funil com assinatura diferente não fica guardado", contextoDe(fisico).recordFunnel == nil, YES);
    objc_disposeClassPair(objc_getClass("BWFunnelNode"));
    instalarFunil(abiDoFunil);
}

static void contratoDaGravacaoDireta(void) {
    gravacaoDiretaLigaNaOrdem();
    gravacaoDiretaCriaOsNos();
    gravacaoDiretaGuardaNoContexto();
    gravacaoDiretaSoUmaVez();
    for (NSUInteger ligacao = 1; ligacao <= 3; ligacao++) {
        gravacaoDiretaComRecusaNaLigacao(ligacao);
        gravacaoDiretaComExcecaoNaLigacao(ligacao);
    }
    gravacaoDiretaEmGrafoSemAsListas();
    gravacaoDiretaComOriginalQueSempreRecusa();
    gravacaoDiretaSemContextoMestre();
    gravacaoDiretaComGrafoQueNaoAceita();
    gravacaoDiretaComFunilInvalido();
    gravacaoDiretaComFunilQueOGrafoRecusa();
    gravacaoDiretaComDetachDeAssinaturaDiferente();
}

