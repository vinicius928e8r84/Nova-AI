#include "foto_cenas.h"

static id dispositivoDeTeste;
static NSMutableArray<NSNumber *> *respostasDaConclusao;

static Conclusao conclusaoQueRegistra(void) {
    return ^(int32_t valor) {
        [respostasDaConclusao addObject:@(valor)];
    };
}

static OBSBridgeContext *prepararCenaDoDispositivo(void) {
    zerar();
    dispositivoDeTeste = [NSObject new];
    respostasDaConclusao = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_physicalClass = classeDoFisicoComCampoEm96();
    return novoContexto(novoFisico(dispositivoDeTeste, nil), nil);
}

static void chamarPreparoDoDispositivo(id conclusao) {
    bridgeDevicePrepare(dispositivoDeTeste, NULL, conclusao);
}

static void conferirOriginalDoDispositivo(NSString *nome) {
    conferir(nome, diario, (@[@"original:preparar"]));
}

static void cenaDoDispositivoSemAOpcaoDeFoto(void) {
    prepararCenaDoDispositivo();
    g_photoPrepareBypass = NO;
    chamarPreparoDoDispositivo(conclusaoQueRegistra());
    conferirOriginalDoDispositivo(@"dispositivo: sem a opção de foto, chama o original");
    conferir(@"dispositivo: sem a opção de foto, não conta desvio", @(g_photoPrepareBypasses), @0);
}

static void cenaDoDispositivoDesviado(void) {
    prepararCenaDoDispositivo();
    NSDate *inicio = [NSDate date];
    __block NSTimeInterval duracao = 0;
    chamarPreparoDoDispositivo(^(int32_t valor) {
        duracao = -[inicio timeIntervalSinceNow];
        [respostasDaConclusao addObject:@(valor)];
    });
    conferir(@"dispositivo: contexto rodando é desviado sem chamar o original", diario, (@[]));
    conferir(@"dispositivo: conta o desvio", @(g_photoPrepareBypasses), @1);
    aguardar(^BOOL{ return respostasDaConclusao.count > 0; });
    conferir(@"dispositivo: a conclusão volta com 0", respostasDaConclusao, (@[@0]));
    conferir(@"dispositivo: a conclusão espera cerca de 100 ms", @(duracao >= 0.09 && duracao < 1.0), @YES);
}

static void cenaDoDispositivoComContextoParado(void) {
    prepararCenaDoDispositivo().running = NO;
    chamarPreparoDoDispositivo(conclusaoQueRegistra());
    conferirOriginalDoDispositivo(@"dispositivo: contexto parado chama o original");
}

static void cenaDoDispositivoDeOutroContexto(void) {
    prepararCenaDoDispositivo();
    g_contexts = [NSMutableDictionary new];
    novoContexto(novoFisico([NSObject new], nil), nil);
    chamarPreparoDoDispositivo(conclusaoQueRegistra());
    conferirOriginalDoDispositivo(@"dispositivo: outro dispositivo chama o original");
}

static void cenaDoDispositivoSemConclusao(void) {
    prepararCenaDoDispositivo();
    chamarPreparoDoDispositivo(nil);
    conferirOriginalDoDispositivo(@"dispositivo: sem conclusão chama o original");
}

static void cenaDoDispositivoSemConcessao(void) {
    prepararCenaDoDispositivo();
    g_enabled = NO;
    chamarPreparoDoDispositivo(conclusaoQueRegistra());
    conferirOriginalDoDispositivo(@"dispositivo: sem concessão chama o original");
}

static void cenaDoDispositivoComCampoDeslocado(void) {
    prepararCenaDoDispositivo();
    g_contexts = [NSMutableDictionary new];
    g_physicalClass = classeDoFisicoComCampoEm88();
    novoContexto(novoFisicoDaClasse(classeDoFisicoComCampoEm88(), dispositivoDeTeste, nil), nil);
    chamarPreparoDoDispositivo(conclusaoQueRegistra());
    conferirOriginalDoDispositivo(@"dispositivo: campo fora do deslocamento 96 chama o original");
}

static void cenaDoDispositivoSemClasseFisica(void) {
    prepararCenaDoDispositivo();
    g_physicalClass = Nil;
    chamarPreparoDoDispositivo(conclusaoQueRegistra());
    conferirOriginalDoDispositivo(@"dispositivo: sem a classe física chama o original");
    esperarSemEfeito();
    conferir(@"dispositivo: nenhuma conclusão chega sozinha", respostasDaConclusao, (@[]));
}

static id fluxoDeTeste;
static id grafoDeTeste;
static id configuracaoDeFoto;

static NSDictionary *fluxoEsperado(id porta, NSArray<NSNumber *> *contagens) {
    return @{@"portType": porta, @"expectedFrameCaptureCount": contagens[0],
             @"expectedTimeMachineFrameCaptureCount": contagens[1], @"timeMachineFrameCount": contagens[2]};
}

static NSDictionary *registroEsperadoDoFluxo(void) {
    return @{
        @"settingsID": @7, @"captureFlags": @3, @"captureType": [NSNull null],
        @"streams": @[fluxoEsperado(@"PortTypeBack", @[@1, @2, @3]), fluxoEsperado(@"<nil>", @[@4, @5, @6]),
                      fluxoEsperado(@"PortTypeFront", @[@7, @8, @9]), fluxoEsperado(@"PortTypeTele", @[@10, @11, @12])]};
}

static NSArray *fluxosDaConfiguracaoDeTeste(void) {
    return @[
        novoFluxoDaConfiguracao(@"PortTypeBack", @[@1, @2, @3]),
        novoFluxoDaConfiguracao(nil, @[@4, @5, @6]),
        novoFluxoDaConfiguracao(@"PortTypeFront", @[@7, @8, @9]),
        novoFluxoDaConfiguracao(@"PortTypeTele", @[@10, @11, @12]),
        novoFluxoDaConfiguracao(@"PortTypeExtra", @[@13, @14, @15])];
}

static void prepararCenaDoFluxo(void) {
    zerar();
    g_photoPrepareBypass = YES;
    fluxoDeTeste = [classeDoFluxoComAviso() new];
    grafoDeTeste = [NSObject new];
    configuracaoDeFoto = novaConfiguracao(@7, fluxosDaConfiguracaoDeTeste());
}

static OBSBridgeContext *novoContextoDoFluxo(id fluxo, id grafo) {
    return novoContexto(novoFisico(nil, fluxo), grafo);
}

static void chamarPreparoDoFluxo(id configuracao) {
    bridgeStreamPrepareStill(fluxoDeTeste, NULL, configuracao);
}

static void cenaDoFluxoSemAOpcaoDeFoto(void) {
    prepararCenaDoFluxo();
    g_photoPrepareBypass = NO;
    OBSBridgeContext *contexto = novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: sem a opção de foto só chama o original", diario, (@[@"original:fluxo"]));
    conferir(@"fluxo: sem a opção de foto não grava as configurações", g_lastPhotoStreamSettings, nil);
    conferir(@"fluxo: sem a opção de foto não guarda o pedido", contexto.pendingPhotoSettings, nil);
}

static void cenaDoFluxoComPedidoDeFoto(void) {
    prepararCenaDoFluxo();
    OBSBridgeContext *contexto = novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: chama o original antes do aviso de foto", diario, (@[@"original:fluxo", @"aviso"]));
    conferir(@"fluxo: grava as configurações com no máximo 4 fluxos", g_lastPhotoStreamSettings, registroEsperadoDoFluxo());
    conferir(@"fluxo: guarda a configuração pedida no contexto", @(contexto.pendingPhotoSettings == configuracaoDeFoto), @YES);
    conferir(@"fluxo: guarda o fluxo pedido no contexto", @(contexto.pendingPhotoStream == fluxoDeTeste), @YES);
    conferir(@"fluxo: conta um pedido de foto", @(g_photoStillRequests), @1);
    conferir(@"fluxo: conta o aviso sintético", @(g_photoSyntheticWillCaptures), @1);
}

static void cenaDoFluxoComContextoMestre(void) {
    prepararCenaDoFluxo();
    OBSBridgeContext *escravo = novoContextoDoFluxo([NSObject new], grafoDeTeste);
    escravo.masterSource = NO;
    OBSBridgeContext *contexto = novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    contexto.masterSource = NO;
    OBSBridgeContext *mestre = novoContextoDoFluxo([NSObject new], grafoDeTeste);
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: o pedido vai para o contexto mestre do mesmo grafo", @(mestre.pendingPhotoSettings == configuracaoDeFoto && mestre.pendingPhotoStream == fluxoDeTeste), @YES);
    conferir(@"fluxo: os outros contextos não recebem o pedido", @(escravo.pendingPhotoSettings == nil && contexto.pendingPhotoSettings == nil), @YES);
    conferir(@"fluxo: avisa uma vez", diario, (@[@"original:fluxo", @"aviso"]));
}

static void cenaDoFluxoComMestreDeOutroGrafo(void) {
    prepararCenaDoFluxo();
    OBSBridgeContext *mestre = novoContextoDoFluxo([NSObject new], [NSObject new]);
    novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste).masterSource = NO;
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: mestre de outro grafo não recebe o pedido", @(mestre.pendingPhotoSettings == nil), @YES);
    conferir(@"fluxo: sem mestre no grafo não conta pedido", @(g_photoStillRequests), @0);
    conferir(@"fluxo: sem mestre no grafo ainda grava as configurações", g_lastPhotoStreamSettings, registroEsperadoDoFluxo());
    conferir(@"fluxo: sem mestre no grafo não avisa", diario, (@[@"original:fluxo"]));
}

static void cenaDoFluxoComContextoParado(void) {
    prepararCenaDoFluxo();
    novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste).running = NO;
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: contexto parado não conta pedido", @(g_photoStillRequests), @0);
}

static void cenaDoFluxoSemConfiguracao(void) {
    prepararCenaDoFluxo();
    novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    chamarPreparoDoFluxo(nil);
    conferir(@"fluxo: sem configuração só chama o original", diario, (@[@"original:fluxo"]));
    conferir(@"fluxo: sem configuração não grava", g_lastPhotoStreamSettings, nil);
}

static void cenaDoFluxoSemConcessao(void) {
    prepararCenaDoFluxo();
    g_enabled = NO;
    novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: sem concessão só chama o original", diario, (@[@"original:fluxo"]));
    conferir(@"fluxo: sem concessão não grava", g_lastPhotoStreamSettings, nil);
}

static void cenaDoFluxoSemOMetodoDeAviso(void) {
    prepararCenaDoFluxo();
    fluxoDeTeste = [classeDoFluxoSemAviso() new];
    OBSBridgeContext *contexto = novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    chamarPreparoDoFluxo(configuracaoDeFoto);
    conferir(@"fluxo: sem o método de aviso o pedido ainda é guardado", @(contexto.pendingPhotoStream == fluxoDeTeste), @YES);
    conferir(@"fluxo: sem o método de aviso conta o pedido", @(g_photoStillRequests), @1);
    conferir(@"fluxo: sem o método de aviso não conta aviso", @(g_photoSyntheticWillCaptures), @0);
    conferir(@"fluxo: sem o método de aviso só chama o original", diario, (@[@"original:fluxo"]));
}

static void cenaDoFluxoComListaQueNaoELista(void) {
    prepararCenaDoFluxo();
    novoContextoDoFluxo(fluxoDeTeste, grafoDeTeste);
    chamarPreparoDoFluxo(novaConfiguracao(@8, @"não é lista"));
    conferir(@"fluxo: lista de fluxos que não é lista vira vazia", g_lastPhotoStreamSettings,
        (@{@"settingsID": @8, @"captureFlags": @3, @"captureType": [NSNull null], @"streams": @[]}));
}

static id noDaMaquinaDeTeste;

static id novoNoDaMaquinaSemSaidas(void) {
    return [classeDaMaquina() new];
}

static id novoNoDaMaquina(void) {
    id no = novoNoDaMaquinaSemSaidas();
    guardar(no, @"PortTypeBack", [NSObject new]);
    guardar(no, @"OBSBridgeStill", [NSObject new]);
    return no;
}

static CMSampleBufferRef amostraDaMaquina(NSString *porta, NSNumber *identificador) {
    CMSampleBufferRef amostra = amostraMarcada(identificador);
    definirMetadados(amostra, @{@"PortType": porta, @"Outro": @"valor"});
    return amostra;
}

static void prepararCenaDaMaquina(void) {
    zerar();
    noDaMaquinaDeTeste = novoNoDaMaquina();
}

static void cenaDaMaquinaComPedidoDaPonte(void) {
    prepararCenaDaMaquina();
    CMSampleBufferRef amostra = amostraDaMaquina(@"OBSBridgeStill", @21);
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, amostra, nil);
    conferir(@"máquina de tempo: porta do pedido é trocada pela traseira antes do original", diario, (@[@"original:render:PortTypeBack"]));
    conferir(@"máquina de tempo: guarda o resto dos metadados", metadadosDaAmostra(amostra)[@"Outro"], @"valor");
    conferir(@"máquina de tempo: conta a troca de porta", @(g_photoPortRemaps), @1);
    conferir(@"máquina de tempo: grava o último quadro", g_lastTimeMachineFrame,
        (@{@"backOutput": @YES, @"bridgeOutput": @YES, @"hasImage": @YES, @"settingsID": @21}));
}

static void cenaDaMaquinaSemAsSaidas(void) {
    prepararCenaDaMaquina();
    bridgeTimeMachineRender(novoNoDaMaquinaSemSaidas(), NULL, amostraDaMaquina(@"OBSBridgeStill", @22), nil);
    conferir(@"máquina de tempo: sem as saídas grava falso nas duas", g_lastTimeMachineFrame,
        (@{@"backOutput": @NO, @"bridgeOutput": @NO, @"hasImage": @YES, @"settingsID": @22}));
}

static void cenaDaMaquinaComOutraPorta(void) {
    prepararCenaDaMaquina();
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, amostraDaMaquina(@"PortTypeFront", @23), nil);
    conferir(@"máquina de tempo: outra porta passa direto", diario, (@[@"original:render:PortTypeFront"]));
    conferir(@"máquina de tempo: outra porta não conta troca", @(g_photoPortRemaps), @0);
    conferir(@"máquina de tempo: outra porta não grava quadro", g_lastTimeMachineFrame, nil);
}

static void cenaDaMaquinaSemConcessao(void) {
    prepararCenaDaMaquina();
    g_enabled = NO;
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, amostraDaMaquina(@"OBSBridgeStill", @24), nil);
    conferir(@"máquina de tempo: sem concessão a porta continua a do pedido", diario, (@[@"original:render:OBSBridgeStill"]));
    conferir(@"máquina de tempo: sem concessão não conta troca", @(g_photoPortRemaps), @0);
}

static void cenaDaMaquinaSemConfiguracaoDeFoto(void) {
    prepararCenaDaMaquina();
    CMSampleBufferRef amostra = amostraPequena();
    definirMetadados(amostra, @{@"PortType": @"OBSBridgeStill"});
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, amostra, nil);
    conferir(@"máquina de tempo: sem configuração de foto passa direto", diario, (@[@"original:render:OBSBridgeStill"]));
}

static void cenaDaMaquinaComMetadadosQueNaoSaoDicionario(void) {
    prepararCenaDaMaquina();
    CMSampleBufferRef amostra = amostraMarcada(@25);
    definirMetadados(amostra, @"não é dicionário");
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, amostra, nil);
    conferir(@"máquina de tempo: metadados que não são dicionário não contam troca", @(g_photoPortRemaps), @0);
}

static void cenaDaMaquinaComAmostraSemImagem(void) {
    prepararCenaDaMaquina();
    CMSampleBufferRef amostra = amostraSemImagem();
    marcarComConfiguracao(amostra, @26);
    definirMetadados(amostra, @{@"PortType": @"OBSBridgeStill"});
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, amostra, nil);
    conferir(@"máquina de tempo: amostra sem imagem grava hasImage falso", g_lastTimeMachineFrame,
        (@{@"backOutput": @YES, @"bridgeOutput": @YES, @"hasImage": @NO, @"settingsID": @26}));
}

static void cenaDaMaquinaComAmostraNula(void) {
    prepararCenaDaMaquina();
    bridgeTimeMachineRender(noDaMaquinaDeTeste, NULL, NULL, nil);
    conferir(@"máquina de tempo: amostra nula passa direto", diario, (@[@"original:render:sem amostra"]));
}

static void cenaDoManejoDaMaquina(void) {
    zerar();
    bridgeTimeMachineHandle(nil, NULL, amostraMarcada(@31));
    bridgeTimeMachineHandle(nil, NULL, amostraPequena());
    bridgeTimeMachineHandle(nil, NULL, NULL);
    conferir(@"manejo: só amostra com configuração de foto é contada", @(g_photoTimeMachineHandles), @1);
    conferir(@"manejo: sempre chama o original", diario, (@[@"original:manejo", @"original:manejo", @"original:manejo"]));
}

static void cenaDoCompletoDaMaquina(void) {
    zerar();
    respostaDoCompleto = YES;
    conferir(@"completo: devolve a resposta do original", @(bridgeTimeMachineComplete(nil, NULL)), @YES);
    respostaDoCompleto = NO;
    conferir(@"completo: devolve também a resposta falsa", @(bridgeTimeMachineComplete(nil, NULL)), @NO);
    conferir(@"completo: conta as verificações", @(g_photoTimeMachineCompleteChecks), @2);
    conferir(@"completo: conta só as respostas verdadeiras", @(g_photoTimeMachineCompleteTrue), @1);
}

static void (*const cenas[])(void) = {
    cenaDoDispositivoSemAOpcaoDeFoto, cenaDoDispositivoDesviado, cenaDoDispositivoComContextoParado,
    cenaDoDispositivoDeOutroContexto, cenaDoDispositivoSemConclusao, cenaDoDispositivoSemConcessao,
    cenaDoDispositivoComCampoDeslocado, cenaDoDispositivoSemClasseFisica,
    cenaDoFluxoSemAOpcaoDeFoto, cenaDoFluxoComPedidoDeFoto, cenaDoFluxoComContextoMestre,
    cenaDoFluxoComMestreDeOutroGrafo, cenaDoFluxoComContextoParado, cenaDoFluxoSemConfiguracao,
    cenaDoFluxoSemConcessao, cenaDoFluxoSemOMetodoDeAviso, cenaDoFluxoComListaQueNaoELista,
    cenaDaMaquinaComPedidoDaPonte, cenaDaMaquinaSemAsSaidas, cenaDaMaquinaComOutraPorta,
    cenaDaMaquinaSemConcessao, cenaDaMaquinaSemConfiguracaoDeFoto, cenaDaMaquinaComMetadadosQueNaoSaoDicionario,
    cenaDaMaquinaComAmostraSemImagem, cenaDaMaquinaComAmostraNula, cenaDoManejoDaMaquina, cenaDoCompletoDaMaquina,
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
