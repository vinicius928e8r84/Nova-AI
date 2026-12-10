static FalsoFisico *segundaImagemQueFalhaNaLigacao(FalsoGrafo *grafo, FalsaEntrada *entrada, BOOL *ligou) {
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    *ligou = ligarNoGrafo(grafo, fisico.previewOutput, entrada);
    return fisico;
}

static void conferirSegundaImagemForaDoGrafo(NSString *caso, FalsoGrafo *grafo, FalsoFisico *fisico, FalsaEntrada *entrada, BOOL ligou) {
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir([caso stringByAppendingString:@" liga a saída real"], ligou, YES);
    conferir([caso stringByAppendingString:@" tentou o substituto antes"], chamadaDoOriginal(1, grafo, @"saida:OBSBridgeSecondImage", entrada), YES);
    conferir([caso stringByAppendingString:@" liga a prévia real depois"], chamadaDoOriginal(2, grafo, fisico.previewOutput, entrada), YES);
    conferir([caso stringByAppendingString:@" deixa no grafo só a fonte do vídeo"], grafoSoComOVideo(grafo, fisico), YES);
    conferir([caso stringByAppendingString:@" esquece a segunda fonte"], contexto.secondImageSource == nil, YES);
    conferir([caso stringByAppendingString:@" não marca a segunda imagem"], contexto.secondImageConnected, NO);
    conferir([caso stringByAppendingString:@" mantém o vídeo ligado"], contexto.videoConnected, YES);
}

static void segundaImagemRecusadaSaiDoGrafo(void) {
    prepararGrafoDeTeste();
    recusaNaChamada = 2;
    FalsoGrafo *grafo = novoGrafo();
    FalsaEntrada *entrada = novaEntrada(nil);
    BOOL ligou = NO;
    FalsoFisico *fisico = segundaImagemQueFalhaNaLigacao(grafo, entrada, &ligou);
    conferirSegundaImagemForaDoGrafo(@"fonte recusada: a segunda imagem recusada", grafo, fisico, entrada, ligou);
}

static void segundaImagemQueLancaSaiDoGrafo(void) {
    prepararGrafoDeTeste();
    lancaNaChamada = 2;
    FalsoGrafo *grafo = novoGrafo();
    FalsaEntrada *entrada = novaEntrada(nil);
    BOOL ligou = NO;
    FalsoFisico *fisico = segundaImagemQueFalhaNaLigacao(grafo, entrada, &ligou);
    conferirSegundaImagemForaDoGrafo(@"fonte recusada: a segunda imagem que lança", grafo, fisico, entrada, ligou);
}

static void fotoEMetadadosRecusadosSaemDoGrafo(void) {
    NSString *casos[2] = {@"foto", @"metadados"};
    for (int i = 0; i < 2; i++) {
        prepararGrafoDeTeste();
        recusaNaChamada = 1;
        FalsoGrafo *grafo = novoGrafo();
        FalsoFisico *fisico = novoFisico(nil, nil);
        id saida = i == 0 ? fisico.stillImageOutput : fisico.detectedObjectsOutput;
        NSString *caso = [@"fonte recusada: " stringByAppendingString:casos[i]];
        conferir([caso stringByAppendingString:@" recusada liga a saída real"], ligarNoGrafo(grafo, saida, novaEntrada(nil)), YES);
        conferir([caso stringByAppendingString:@" recusada sai do grafo"], grafo.nos.count == 0 && grafo.fontes.count == 0, YES);
        OBSBridgeContext *contexto = contextoDe(fisico);
        conferir([caso stringByAppendingString:@" recusada sai do contexto"], contexto.stillSource == nil && contexto.metadataSource == nil, YES);
    }
}

static void fonteQueJaExistiaFicaNoGrafo(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    id fonteDoVideo = contextoDe(fisico).videoSource;
    recusaNaChamada = 2;
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"fonte recusada: a segunda ligação do vídeo recusada liga a saída real", ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"fonte recusada: a segunda ligação do vídeo liga a saída real depois", chamadaDoOriginal(2, grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"fonte recusada: a fonte do vídeo que já estava ligada fica no grafo", grafoSoComOVideo(grafo, fisico), YES);
    conferir(@"fonte recusada: a fonte do vídeo que já estava ligada fica no contexto", contextoDe(fisico).videoSource == fonteDoVideo, YES);
}

static void contratoDasFontesRecusadas(void) {
    segundaImagemRecusadaSaiDoGrafo();
    segundaImagemQueLancaSaiDoGrafo();
    fotoEMetadadosRecusadosSaemDoGrafo();
    fonteQueJaExistiaFicaNoGrafo();
}
