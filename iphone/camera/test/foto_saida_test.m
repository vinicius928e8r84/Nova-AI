#include "foto_cenas.h"

static id destinoDeTeste;

static Class classeDaConexao(NSString *nome) {
    NSArray *ivars = @[@[@"_a", @8, @3, @"@"], @[@"_b", @8, @3, @"@"], @[@"_c", @8, @3, @"@"], @[@"_d", @8, @3, @"@"],
                       @[@"_suspensa", @1, @0, @"c"], @[@"_p1", @1, @0, @"c"], @[@"_p2", @1, @0, @"c"], @[@"_p3", @1, @0, @"c"],
                       @[@"_soEventos", @1, @0, @"c"]];
    Class classe = classeComIvars(nome, ivars);
    getterDeObjeto(classe, @"input");
    ptrdiff_t suspensaEm = ivar_getOffset(class_getInstanceVariable(classe, "_suspensa"));
    ptrdiff_t soEventosEm = ivar_getOffset(class_getInstanceVariable(classe, "_soEventos"));
    if (suspensaEm == 0x28 && soEventosEm == 0x2c) return classe;
    printf("FALHOU deslocamentos da conexão falsa: %td %td\n", suspensaEm, soEventosEm);
    exit(2);
}

static Class classeDaConexaoComRetomada(void) {
    Class classe = classeDaConexao(@"ConexaoComRetomadaFalsa");
    registrarMetodo(classe, @"resumeForEventsOnly:", @"v20@0:8B16", ^(id self, BOOL soEventos) {
        [diario addObject:[NSString stringWithFormat:@"retomou:%d", soEventos]];
    });
    return classe;
}

static id novaConexaoDaClasse(Class classe, id noDeDestino) {
    id conexao = [classe new];
    Class classeDaEntrada = classeSimples(@"EntradaFalsa");
    getterDeObjeto(classeDaEntrada, @"node");
    id entrada = [classeDaEntrada new];
    guardar(entrada, @"node", noDeDestino);
    guardar(conexao, @"input", entrada);
    return conexao;
}

static id novaConexao(id noDeDestino) {
    return novaConexaoDaClasse(classeDaConexaoComRetomada(), noDeDestino);
}

static id novaConexaoSemRetomada(id noDeDestino) {
    return novaConexaoDaClasse(classeDaConexao(@"ConexaoSemRetomadaFalsa"), noDeDestino);
}

static Class classeDaSaida(void) {
    Class classe = classeSimples(@"SaidaFalsa");
    getterDeObjeto(classe, @"node");
    getterDeObjeto(classe, @"connection");
    getterDeObjeto(classe, @"liveFormat");
    registrarMetodo(classe, @"emitSampleBuffer:", @"v24@0:8^{opaqueCMSampleBuffer=}16", ^(id self, CMSampleBufferRef amostra) {
        NSValue *esperada = objc_getAssociatedObject(self, sel_registerName("esperada"));
        [diario addObject:esperada.pointerValue == (void *)amostra ? @"emitiu:igual" : @"emitiu:outra"];
    });
    return classe;
}

static id novaSaida(id dono, id conexao) {
    id saida = [classeDaSaida() new];
    guardar(saida, @"node", dono);
    guardar(saida, @"connection", conexao);
    return saida;
}

static Class classeDoCoordenador(void) {
    NSArray *ivars = @[@[@"_active", @1, @0, @"B"], @[@"_clientExpectedImagesOrErrorsForRequest", @4, @2, @"i"],
                       @[@"_clientReceivedImagesOrErrorsForRequest", @4, @2, @"i"],
                       @[@"_currentResolvedStillImageCaptureSettings", @8, @3, @"@"],
                       @[@"_receivedImagesOrErrorsForRequestByPortType", @8, @3, @"@"]];
    return classeComIvars(@"BWStillImageCoordinatorNode", ivars);
}

static id donoDoCoordenador(void) {
    return [classeDoCoordenador() new];
}

static id donoDaMaquina(void) {
    return [classeDaMaquina() new];
}

static void prepararCenaDaEmissao(void) {
    zerar();
    destinoDeTeste = [classeSimples(@"DestinoFalso") new];
}

static NSDictionary *entradaDaRota(NSString *origem, id destino, NSNumber *largura, NSArray<NSNumber *> *sinais) {
    return @{@"source": origem, @"destination": destino, @"width": largura, @"hasSettings": sinais[0],
             @"hasConnection": sinais[1], @"suspended": sinais[2], @"eventsOnly": sinais[3]};
}

static void emitirDoCoordenador(id conexao, CMSampleBufferRef amostra) {
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), conexao), NULL, amostra);
}

static void emitirDaMaquina(id conexao, CMSampleBufferRef amostra) {
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, amostra);
}

static void cenaDaEmissaoComRotaDaFoto(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    emitirDoCoordenador(novaConexao(destinoDeTeste), amostraMarcada(@41));
    conferir(@"emissão: registra a rota da foto pedida", g_photoRoute,
        (@[entradaDaRota(@"BWStillImageCoordinatorNode", @"DestinoFalso", @4, @[@YES, @YES, @NO, @NO])]));
    conferir(@"emissão: conta a emissão do coordenador", @(g_photoCoordinatorOutputEmits), @1);
    conferir(@"emissão: coordenador não conta emissão da máquina", @(g_photoTimeMachineOutputEmits), @0);
    conferir(@"emissão: chama o original por último", diario, (@[@"original:emitir"]));
}

static void cenaDaEmissaoComImagemLarga(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    id conexao = novaConexao(nil);
    definirCampo(conexao, @"_suspensa", @YES);
    definirCampo(conexao, @"_soEventos", @YES);
    emitirDoCoordenador(conexao, amostraDoTamanho(CGSizeMake(3000, 2)));
    conferir(@"emissão: imagem larga sem configuração entra na rota", g_photoRoute,
        (@[entradaDaRota(@"BWStillImageCoordinatorNode", @"<nil>", @3000, @[@NO, @YES, @YES, @YES])]));
}

static void cenaDaEmissaoComImagemEstreita(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    emitirDoCoordenador(nil, amostraDoTamanho(CGSizeMake(2999, 2)));
    conferir(@"emissão: imagem de 2999 sem configuração fica fora da rota", g_photoRoute, (@[]));
    conferir(@"emissão: coordenador sem conexão ainda conta a emissão", @(g_photoCoordinatorOutputEmits), @1);
}

static void cenaDaEmissaoSemConexao(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    emitirDoCoordenador(nil, amostraMarcada(@41));
    conferir(@"emissão: sem conexão a rota guarda falso e <nil>", g_photoRoute,
        (@[entradaDaRota(@"BWStillImageCoordinatorNode", @"<nil>", @4, @[@YES, @NO, @NO, @NO])]));
}

static void cenaDaEmissaoSemPedidoDeFoto(void) {
    prepararCenaDaEmissao();
    emitirDoCoordenador(novaConexao(nil), amostraMarcada(@41));
    conferir(@"emissão: sem pedido de foto a rota fica vazia", g_photoRoute, (@[]));
}

static void cenaDaEmissaoSemConcessao(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    g_enabled = NO;
    emitirDoCoordenador(novaConexao(nil), amostraMarcada(@41));
    conferir(@"emissão: sem concessão a rota fica vazia", g_photoRoute, (@[]));
}

static void cenaDaEmissaoComARotaCheia(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    for (int i = 0; i < 64; i++) [g_photoRoute addObject:@(i)];
    emitirDoCoordenador(novaConexao(nil), amostraMarcada(@41));
    conferir(@"emissão: a rota para em 64 entradas", @(g_photoRoute.count), @64);
    conferir(@"emissão: a rota cheia não troca a última entrada", g_photoRoute.lastObject, @63);
}

static void cenaDaEmissaoSemDono(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    bridgeOutputEmit(novaSaida(nil, novaConexao(nil)), NULL, amostraMarcada(@41));
    conferir(@"emissão: sem dono não há rota nem contagem", @(g_photoRoute.count + g_photoCoordinatorOutputEmits + g_photoTimeMachineOutputEmits), @0);
    conferir(@"emissão: sem dono ainda chama o original", diario, (@[@"original:emitir"]));
}

static void cenaDaEmissaoDaMaquinaComConexaoSuspensa(void) {
    prepararCenaDaEmissao();
    g_photoStillRequests = 1;
    id conexao = novaConexao(destinoDeTeste);
    definirCampo(conexao, @"_suspensa", @YES);
    emitirDaMaquina(conexao, amostraMarcada(@41));
    conferir(@"emissão: máquina de tempo conta a emissão", @(g_photoTimeMachineOutputEmits), @1);
    conferir(@"emissão: máquina de tempo grava o quadro antes de retomar", g_lastTimeMachineFrame, (@{
        @"backOutput": @YES, @"destination": @"DestinoFalso", @"hasConnection": @YES, @"suspendedBeforeEmit": @YES,
        @"eventsOnlyBeforeEmit": @NO, @"hasImage": @YES, @"settingsID": @41}));
    conferir(@"emissão: conexão suspensa é retomada com NO antes do original", diario, (@[@"retomou:0", @"original:emitir"]));
    conferir(@"emissão: conta a retomada", @(g_photoTimeMachineConnectionsResumed), @1);
    conferir(@"emissão: a máquina de tempo também entra na rota", g_photoRoute,
        (@[entradaDaRota(@"BWStillImageTimeMachineFrameCoordinatorNode", @"DestinoFalso", @4, @[@YES, @YES, @YES, @NO])]));
}

static void cenaDaEmissaoDaMaquinaComConexaoSoDeEventos(void) {
    prepararCenaDaEmissao();
    id conexao = novaConexao(nil);
    definirCampo(conexao, @"_soEventos", @YES);
    emitirDaMaquina(conexao, amostraMarcada(@41));
    conferir(@"emissão: conexão só de eventos é retomada", diario, (@[@"retomou:0", @"original:emitir"]));
    conferir(@"emissão: sem destino grava <nil>", g_lastTimeMachineFrame[@"destination"], @"<nil>");
}

static void cenaDaEmissaoDaMaquinaComConexaoLivre(void) {
    prepararCenaDaEmissao();
    emitirDaMaquina(novaConexao(destinoDeTeste), amostraMarcada(@41));
    conferir(@"emissão: conexão livre não é retomada", diario, (@[@"original:emitir"]));
    conferir(@"emissão: conexão livre conta a emissão", @(g_photoTimeMachineOutputEmits), @1);
}

static void cenaDaEmissaoDaMaquinaSemConcessao(void) {
    prepararCenaDaEmissao();
    g_enabled = NO;
    id conexao = novaConexao(destinoDeTeste);
    definirCampo(conexao, @"_suspensa", @YES);
    definirCampo(conexao, @"_soEventos", @YES);
    emitirDaMaquina(conexao, amostraMarcada(@41));
    conferir(@"emissão: sem concessão a conexão não é retomada", diario, (@[@"original:emitir"]));
    conferir(@"emissão: sem concessão ainda grava o quadro", @(g_lastTimeMachineFrame.count), @7);
}

static void cenaDaEmissaoDaMaquinaSemOMetodoDeRetomada(void) {
    prepararCenaDaEmissao();
    id conexao = novaConexaoSemRetomada(destinoDeTeste);
    definirCampo(conexao, @"_suspensa", @YES);
    definirCampo(conexao, @"_soEventos", @YES);
    emitirDaMaquina(conexao, amostraMarcada(@41));
    conferir(@"emissão: conexão sem o método de retomada não é retomada", diario, (@[@"original:emitir"]));
}

static void cenaDaEmissaoDaMaquinaSemConexao(void) {
    prepararCenaDaEmissao();
    emitirDaMaquina(nil, amostraMarcada(@41));
    conferir(@"emissão: máquina de tempo sem conexão grava falso", g_lastTimeMachineFrame[@"hasConnection"], @NO);
    conferir(@"emissão: máquina de tempo sem conexão não retoma", diario, (@[@"original:emitir"]));
}

static void cenaDaEmissaoDaMaquinaSemConfiguracao(void) {
    prepararCenaDaEmissao();
    emitirDaMaquina(novaConexao(nil), amostraPequena());
    conferir(@"emissão: máquina de tempo sem configuração não conta", @(g_photoTimeMachineOutputEmits), @0);
}

static void cenaDaEmissaoComAmostraNula(void) {
    prepararCenaDaEmissao();
    emitirDaMaquina(novaConexao(nil), NULL);
    conferir(@"emissão: amostra nula só chama o original", diario, (@[@"original:emitir"]));
}

static id novoNoDoCoordenador(void) {
    return [classeDoCoordenador() new];
}

static void definirEstadoDoCoordenador(id no, NSArray *valores) {
    definirCampo(no, @"_active", valores[0]);
    definirCampo(no, @"_clientExpectedImagesOrErrorsForRequest", valores[1]);
    definirCampo(no, @"_clientReceivedImagesOrErrorsForRequest", valores[2]);
    definirCampo(no, @"_currentResolvedStillImageCaptureSettings", valores[3]);
    definirCampo(no, @"_receivedImagesOrErrorsForRequestByPortType", valores[4]);
}

static void cenaDoCoordenadorComConfiguracaoDeFoto(void) {
    zerar();
    g_photoCoordinatorOutputEmits = 5;
    id no = novoNoDoCoordenador();
    definirEstadoDoCoordenador(no, @[@YES, @3, @2, novaConfiguracao(@52, nil), @"traseira=1"]);
    bridgeCoordinatorRender(no, NULL, amostraMarcada(@51), nil);
    conferir(@"coordenador: conta o render com configuração de foto", @(g_photoCoordinatorRenders), @1);
    conferir(@"coordenador: chama o original", diario, (@[@"original:coordenador"]));
    conferir(@"coordenador: ainda não tem o retrato do estado", g_lastCoordinatorState, nil);
    aguardar(^BOOL{ return g_lastCoordinatorState != nil; });
    conferir(@"coordenador: grava o retrato do estado depois de 250 ms", g_lastCoordinatorState, (@{
        @"active": @YES, @"clientExpected": @3, @"clientReceived": @2, @"resolvedSettingsID": @52,
        @"receivedByPort": @"traseira=1", @"coordinatorOutputEmits": @5}));
}

static void cenaDoCoordenadorSemObjetos(void) {
    zerar();
    bridgeCoordinatorRender(novoNoDoCoordenador(), NULL, amostraMarcada(@51), nil);
    aguardar(^BOOL{ return g_lastCoordinatorState != nil; });
    conferir(@"coordenador: sem objetos grava <nil> e nulos", g_lastCoordinatorState, (@{
        @"active": @NO, @"clientExpected": @0, @"clientReceived": @0, @"resolvedSettingsID": [NSNull null],
        @"receivedByPort": @"<nil>", @"coordinatorOutputEmits": @0}));
}

static void cenaDoCoordenadorSemConfiguracaoDeFoto(void) {
    zerar();
    bridgeCoordinatorRender(novoNoDoCoordenador(), NULL, amostraPequena(), nil);
    esperarSemEfeito();
    conferir(@"coordenador: amostra sem configuração não conta", @(g_photoCoordinatorRenders), @0);
    conferir(@"coordenador: amostra sem configuração não grava retrato", g_lastCoordinatorState, nil);
    conferir(@"coordenador: amostra sem configuração chama o original", diario, (@[@"original:coordenador"]));
}

static void cenaDoCoordenadorComAmostraNula(void) {
    zerar();
    bridgeCoordinatorRender(novoNoDoCoordenador(), NULL, NULL, nil);
    conferir(@"coordenador: amostra nula só chama o original", diario, (@[@"original:coordenador"]));
}

static id novoNoDoGNR(id saidas) {
    Class classe = classeSimples(@"NoGNRFalso");
    getterDeObjeto(classe, @"outputs");
    id no = [classe new];
    guardar(no, @"outputs", saidas);
    return no;
}

static id novaSaidaDesconectadaDoGNR(NSString *formato) {
    id saida = novaSaida(nil, nil);
    guardar(saida, @"liveFormat", formato);
    return saida;
}

static id novaSaidaDoGNR(NSString *formato, CMSampleBufferRef esperada) {
    id saida = novaSaida(nil, [NSObject new]);
    guardar(saida, @"liveFormat", formato);
    guardar(saida, @"esperada", [NSValue valueWithPointer:esperada]);
    return saida;
}

static id novaEntradaDoGNR(NSString *formato) {
    Class classe = classeSimples(@"EntradaDoGNRFalsa");
    getterDeObjeto(classe, @"liveFormat");
    id entrada = [classe new];
    guardar(entrada, @"liveFormat", formato);
    return entrada;
}

static NSDictionary *retratoDoQuadroDoGNR(NSNumber *conectadas, NSArray<NSString *> *formatos, NSString *dimensao, NSNumber *compativel) {
    return @{@"connectedOutputs": conectadas, @"inputFormat": formatos[0], @"outputFormat": formatos[1],
             @"sampleDimensions": dimensao, @"samplePixelFormat": formatos[2], @"compatible": compativel};
}

static void cenaDoGNRComFormatoCompativel(void) {
    zerar();
    CMSampleBufferRef amostra = amostraMarcada(@61);
    bridgeGNRRender(novoNoDoGNR(@[novaSaidaDoGNR(@"Saida 4 x 6 BGRA", amostra)]), NULL, amostra, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: formato compatível vai direto para a saída sem chamar o original", diario, (@[@"emitiu:igual"]));
    conferir(@"GNR: conta o desvio", @(g_photoGNRBypasses), @1);
    conferir(@"GNR: grava o último quadro compatível", g_lastGNRFrame,
        retratoDoQuadroDoGNR(@1, @[@"Entrada", @"Saida 4 x 6 BGRA", @"BGRA"], @"4 x 6", @YES));
}

static void cenaDoGNRComDimensaoDiferente(void) {
    zerar();
    CMSampleBufferRef amostra = amostraMarcada(@61);
    bridgeGNRRender(novoNoDoGNR(@[novaSaidaDoGNR(@"Saida 8 x 6 BGRA", amostra)]), NULL, amostra, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: dimensão diferente chama o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: dimensão diferente não conta desvio", @(g_photoGNRBypasses), @0);
    conferir(@"GNR: dimensão diferente grava compatível falso", g_lastGNRFrame[@"compatible"], @NO);
}

static void cenaDoGNRComPixelDiferente(void) {
    zerar();
    CMSampleBufferRef amostra = amostraMarcada(@61);
    bridgeGNRRender(novoNoDoGNR(@[novaSaidaDoGNR(@"Saida 4 x 6 420f", amostra)]), NULL, amostra, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: formato de pixel diferente chama o original", diario, (@[@"original:gnr"]));
}

static void cenaDoGNRComDuasSaidasConectadas(void) {
    zerar();
    CMSampleBufferRef amostra = amostraMarcada(@61);
    id saidas = @[novaSaidaDoGNR(@"Saida 4 x 6 BGRA", amostra), novaSaidaDoGNR(@"Saida 4 x 6 BGRA", amostra)];
    bridgeGNRRender(novoNoDoGNR(saidas), NULL, amostra, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: duas saídas conectadas chamam o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: duas saídas conectadas gravam <nil> como formato de saída", g_lastGNRFrame,
        retratoDoQuadroDoGNR(@2, @[@"Entrada", @"<nil>", @"BGRA"], @"4 x 6", @NO));
}

static void cenaDoGNRComSaidaSemConexaoESemEntrada(void) {
    zerar();
    CMSampleBufferRef amostra = amostraMarcada(@61);
    id saidas = @[novaSaidaDesconectadaDoGNR(@"Saida 4 x 6 BGRA"), novaSaidaDoGNR(@"Saida 4 x 6 BGRA", amostra)];
    bridgeGNRRender(novoNoDoGNR(saidas), NULL, amostra, nil);
    conferir(@"GNR: saída sem conexão não conta", g_lastGNRFrame[@"connectedOutputs"], @1);
    conferir(@"GNR: sem entrada grava <nil> como formato de entrada", g_lastGNRFrame[@"inputFormat"], @"<nil>");
    conferir(@"GNR: sem entrada ainda desvia pela saída única", diario, (@[@"emitiu:igual"]));
}

static void cenaDoGNRComSaidasQueNaoSaoLista(void) {
    zerar();
    bridgeGNRRender(novoNoDoGNR(@"não é lista"), NULL, amostraMarcada(@61), novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: saídas que não são lista contam zero", g_lastGNRFrame[@"connectedOutputs"], @0);
    conferir(@"GNR: sem saída chama o original", diario, (@[@"original:gnr"]));
}

static void cenaDoGNRComAmostraSemImagem(void) {
    zerar();
    CMSampleBufferRef amostra = amostraSemImagem();
    marcarComConfiguracao(amostra, @62);
    bridgeGNRRender(novoNoDoGNR(@[novaSaidaDoGNR(@" 0 x 0 ", amostra)]), NULL, amostra, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: amostra sem imagem grava 0 x 0 e formato vazio", g_lastGNRFrame,
        retratoDoQuadroDoGNR(@1, @[@"Entrada", @" 0 x 0 ", @""], @"0 x 0", @NO));
    conferir(@"GNR: amostra sem imagem chama o original", diario, (@[@"original:gnr"]));
}

static void cenaDoGNRSemConfiguracaoDeFoto(void) {
    zerar();
    bridgeGNRRender(novoNoDoGNR(@[]), NULL, amostraPequena(), nil);
    conferir(@"GNR: amostra sem configuração só chama o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: amostra sem configuração não grava", g_lastGNRFrame, nil);
}

static void cenaDoGNRSemConcessao(void) {
    zerar();
    g_enabled = NO;
    bridgeGNRRender(novoNoDoGNR(@[]), NULL, amostraMarcada(@61), nil);
    conferir(@"GNR: sem concessão só chama o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: sem concessão não grava", g_lastGNRFrame, nil);
}

static void cenaDoGNRComAmostraNula(void) {
    zerar();
    bridgeGNRRender(novoNoDoGNR(@[]), NULL, NULL, nil);
    conferir(@"GNR: amostra nula só chama o original", diario, (@[@"original:gnr"]));
}

static void (*const cenas[])(void) = {
    cenaDaEmissaoComRotaDaFoto, cenaDaEmissaoComImagemLarga, cenaDaEmissaoComImagemEstreita,
    cenaDaEmissaoSemConexao, cenaDaEmissaoSemPedidoDeFoto, cenaDaEmissaoSemConcessao, cenaDaEmissaoComARotaCheia,
    cenaDaEmissaoSemDono, cenaDaEmissaoDaMaquinaComConexaoSuspensa, cenaDaEmissaoDaMaquinaComConexaoSoDeEventos,
    cenaDaEmissaoDaMaquinaComConexaoLivre, cenaDaEmissaoDaMaquinaSemConcessao,
    cenaDaEmissaoDaMaquinaSemOMetodoDeRetomada, cenaDaEmissaoDaMaquinaSemConexao,
    cenaDaEmissaoDaMaquinaSemConfiguracao, cenaDaEmissaoComAmostraNula,
    cenaDoCoordenadorComConfiguracaoDeFoto, cenaDoCoordenadorSemObjetos, cenaDoCoordenadorSemConfiguracaoDeFoto,
    cenaDoCoordenadorComAmostraNula,
    cenaDoGNRComFormatoCompativel, cenaDoGNRComDimensaoDiferente, cenaDoGNRComPixelDiferente,
    cenaDoGNRComDuasSaidasConectadas, cenaDoGNRComSaidaSemConexaoESemEntrada, cenaDoGNRComSaidasQueNaoSaoLista,
    cenaDoGNRComAmostraSemImagem, cenaDoGNRSemConfiguracaoDeFoto, cenaDoGNRSemConcessao, cenaDoGNRComAmostraNula,
};

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 0);
    @autoreleasepool {
        amostrasVivas = [NSMutableArray array];
        for (size_t i = 0; i < sizeof(cenas) / sizeof(cenas[0]); i++) cenas[i]();
    }
    printf(falhas ? "FOTO: %d FALHAS\n" : "FOTO: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
