static NSData *blocoDePcm(NSUInteger tamanho, uint8_t valor) {
    NSMutableData *bloco = [NSMutableData dataWithLength:tamanho];
    memset(bloco.mutableBytes, valor, tamanho);
    return bloco;
}

static NSData *corpoDePcm(NSArray<NSData *> *blocos, unsigned long long primeira) {
    NSMutableData *corpo = [NSMutableData dataWithBytes:"OBP1" length:4];
    for (NSUInteger i = 0; i < blocos.count; i++) {
        unsigned long long sequencia = primeira + i;
        uint8_t cabecalho[10];
        for (int byte = 0; byte < 8; byte++) cabecalho[byte] = (uint8_t)(sequencia >> (56 - 8 * byte));
        cabecalho[8] = (uint8_t)(blocos[i].length >> 8);
        cabecalho[9] = (uint8_t)blocos[i].length;
        [corpo appendBytes:cabecalho length:sizeof(cabecalho)];
        [corpo appendData:blocos[i]];
    }
    return corpo;
}

static NSString *pedidoDePcm(unsigned long long depois, NSString *protocolo) {
    return [NSString stringWithFormat:@"GET /s/%@/pcm?after=%llu %@", tokenDeAudio, depois, protocolo];
}

static CMFormatDescriptionRef formatoDePcm(Float64 taxa, UInt32 canais, UInt32 bits, BOOL ponto) {
    AudioStreamBasicDescription descricao;
    memset(&descricao, 0, sizeof(descricao));
    descricao.mSampleRate = taxa;
    descricao.mFormatID = kAudioFormatLinearPCM;
    descricao.mChannelsPerFrame = canais;
    descricao.mFramesPerPacket = 1;
    descricao.mBitsPerChannel = bits;
    descricao.mBytesPerFrame = canais * bits / 8;
    descricao.mBytesPerPacket = descricao.mBytesPerFrame;
    descricao.mFormatFlags = (ponto ? kAudioFormatFlagIsFloat : kAudioFormatFlagIsSignedInteger) | kAudioFormatFlagIsPacked;
    CMFormatDescriptionRef retorno = NULL;
    CMAudioFormatDescriptionCreate(kCFAllocatorDefault, &descricao, 0, NULL, 0, NULL, NULL, &retorno);
    return retorno;
}

static void prepararPcm(void) {
    prepararBusca(YES);
    prepararSaidaDeAudio();
    limparFilaDePcm();
    g_pcmSubstituido = 0; g_pcmSilenciado = 0; g_pcmNaoTrocado = 0; g_pcmFalhasDeBusca = 0;
}

static void buscarPcm(NSUInteger pedidosEsperados) {
    fetchPcm();
    esperarPedidos(pedidosEsperados);
    usleep(150000);
}

static void encherFilaDePcm(NSArray<NSData *> *blocos, unsigned long long primeira) {
    respostaDoServidor = respostaHttp(200, corpoDePcm(blocos, primeira));
    NSUInteger pedidos = totalDePedidos();
    fetchPcm();
    esperarPedidos(pedidos + 1);
    usleep(150000);
}

static NSData *passarPelaFila(CMFormatDescriptionRef formato, NSUInteger tamanho) {
    CMSampleBufferRef amostra = amostraDeAudio(formato, blocoDePcm(tamanho, 0xEE));
    substituirPcmDaFila(amostra);
    NSData *bytes = bytesDaAmostra(amostra);
    CFRelease(amostra);
    return bytes;
}

static void buscaDePcmEmSequencia(BOOL peloSocket, NSString *transporte, NSString *protocolo) {
    prepararPcm();
    prepararBusca(peloSocket);
    NSString *prefixo = [@"pcm " stringByAppendingString:transporte];
    respostaDoServidor = respostaHttp(200, corpoDePcm(@[blocoDePcm(4, 1), blocoDePcm(4, 2), blocoDePcm(4, 3)], 1));
    buscarPcm(1);
    conferir([prefixo stringByAppendingString:@": pede a partir da sequência 0"], [pedidosDoServidor.firstObject isEqualToString:pedidoDePcm(0, protocolo)], YES);
    respostaDoServidor = respostaHttp(200, corpoDePcm(@[blocoDePcm(4, 3), blocoDePcm(4, 4)], 3));
    buscarPcm(2);
    conferir([prefixo stringByAppendingString:@": pede a partir da sequência 3"], [pedidosDoServidor.lastObject isEqualToString:pedidoDePcm(3, protocolo)], YES);
    NSMutableData *esperado = [NSMutableData data];
    for (uint8_t valor = 1; valor <= 4; valor++) [esperado appendData:blocoDePcm(4, valor)];
    CMFormatDescriptionRef formato = formatoDePcm(48000, 1, 16, NO);
    conferir([prefixo stringByAppendingString:@": guarda os blocos sem repetir a sequência"], [passarPelaFila(formato, 16) isEqualToData:esperado], YES);
    conferir([prefixo stringByAppendingString:@": nenhuma falha"], g_pcmFalhasDeBusca == 0, YES);
    CFRelease(formato);
}

static void trocaDePcm(void) {
    prepararPcm();
    encherFilaDePcm(@[blocoDePcm(6, 0x11), blocoDePcm(6, 0x22)], 1);
    CMFormatDescriptionRef formato = formatoDePcm(48000, 1, 16, NO);
    conferir(@"pcm troca: o primeiro bloco da fila vai no lugar do som do microfone", [passarPelaFila(formato, 4) isEqualToData:blocoDePcm(4, 0x11)], YES);
    NSMutableData *restante = [blocoDePcm(2, 0x11) mutableCopy];
    [restante appendData:blocoDePcm(2, 0x22)];
    conferir(@"pcm troca: o resto do bloco segue no próximo", [passarPelaFila(formato, 4) isEqualToData:restante], YES);
    conferir(@"pcm troca: conta duas trocas e nenhum silêncio", g_pcmSubstituido == 2 && g_pcmSilenciado == 0, YES);
    NSMutableData *acabou = [blocoDePcm(4, 0x22) mutableCopy];
    [acabou appendData:blocoDePcm(4, 0)];
    conferir(@"pcm troca: fila que acaba completa com silêncio, nunca com o microfone", [passarPelaFila(formato, 8) isEqualToData:acabou], YES);
    conferir(@"pcm troca: o bloco incompleto conta um silêncio", g_pcmSubstituido == 3 && g_pcmSilenciado == 1, YES);
    conferir(@"pcm troca: fila vazia entrega só silêncio", [passarPelaFila(formato, 8) isEqualToData:blocoDePcm(8, 0)] && g_pcmSilenciado == 2, YES);
    CFRelease(formato);
}

static void microfoneNumGrafoProprio(void) {
    prepararPcm();
    encherFilaDePcm(@[blocoDePcm(4, 0x33)], 1);
    id grafoDoVideo = [NSObject new];
    g_redirectedGraphs = [NSMutableSet setWithObject:[NSValue valueWithPointer:(__bridge const void *)grafoDoVideo]];
    CMFormatDescriptionRef formato = formatoDePcm(48000, 1, 16, NO);
    conferir(@"pcm: o microfone chega num grafo próprio, fora dos redirecionados, e é trocado enquanto o vídeo do app está redirecionado", [passarPelaFila(formato, 4) isEqualToData:blocoDePcm(4, 0x33)] && g_pcmSubstituido == 1, YES);
    CFRelease(formato);
}

static void filaDePcmAparada(void) {
    prepararPcm();
    NSMutableArray *blocos = [NSMutableArray array];
    for (uint8_t i = 1; i <= 5; i++) [blocos addObject:blocoDePcm(8000, i)];
    encherFilaDePcm(blocos, 1);
    CMFormatDescriptionRef formato = formatoDePcm(48000, 1, 16, NO);
    NSData *saida = passarPelaFila(formato, 19200);
    const uint8_t *bytes = saida.bytes;
    conferir(@"pcm fila: guarda só os 19200 bytes mais novos", bytes[0] == 3 && bytes[3199] == 3 && bytes[3200] == 4 && bytes[11200] == 5 && bytes[19199] == 5, YES);
    conferir(@"pcm fila: depois deles só há silêncio", [passarPelaFila(formato, 4) isEqualToData:blocoDePcm(4, 0)], YES);
    CFRelease(formato);
}

static void semTrocaDePcm(NSString *nome, CMFormatDescriptionRef formato, void (^alterar)(void)) {
    prepararPcm();
    encherFilaDePcm(@[blocoDePcm(8, 0x11)], 1);
    alterar();
    NSData *entregue = passarPelaFila(formato, 8);
    conferir([nome stringByAppendingString:@": deixa a amostra como veio"], [entregue isEqualToData:blocoDePcm(8, 0xEE)], YES);
    conferir([nome stringByAppendingString:@": não conta troca nem silêncio"], g_pcmSubstituido + g_pcmSilenciado + g_pcmNaoTrocado == 0, YES);
    if (formato) CFRelease(formato);
}

static void formatosQueNaoSaoDaFila(void) {
    semTrocaDePcm(@"pcm: 44,1 kHz", formatoDePcm(44100, 1, 16, NO), ^{});
    semTrocaDePcm(@"pcm: estéreo", formatoDePcm(48000, 2, 16, NO), ^{});
    semTrocaDePcm(@"pcm: 32 bits em ponto flutuante", formatoDePcm(48000, 1, 32, YES), ^{});
    semTrocaDePcm(@"pcm: AAC", formatoDeAudio(kAudioFormatMPEG4AAC), ^{});
    semTrocaDePcm(@"pcm: vídeo", formatoDeVideo(), ^{});
    semTrocaDePcm(@"pcm: injeção desligada", formatoDePcm(48000, 1, 16, NO), ^{ g_audioInjection = NO; });
    semTrocaDePcm(@"pcm: nenhum grafo de vídeo redirecionado", formatoDePcm(48000, 1, 16, NO), ^{ [g_redirectedGraphs removeAllObjects]; });
    semTrocaDePcm(@"pcm: concessão desligada", formatoDePcm(48000, 1, 16, NO), ^{ g_enabled = NO; });
    prepararPcm();
    substituirPcmDaFila(NULL);
    conferir(@"pcm: amostra nula não faz nada", g_pcmSubstituido + g_pcmSilenciado + g_pcmNaoTrocado == 0, YES);
}

static void quadrosInvalidosDePcm(NSString *nome, NSArray<NSData *> *blocos, NSUInteger bytesEsperados) {
    prepararPcm();
    encherFilaDePcm(blocos, 1);
    CMFormatDescriptionRef formato = formatoDePcm(48000, 1, 16, NO);
    NSData *saida = passarPelaFila(formato, 16);
    NSUInteger guardados = 0;
    const uint8_t *bytes = saida.bytes;
    while (guardados < saida.length && bytes[guardados]) guardados++;
    conferir([nome stringByAppendingString:@": guarda só os blocos antes do inválido"], guardados == bytesEsperados, YES);
    CFRelease(formato);
}

static NSData *passarPelaFilaVazia(void) {
    CMFormatDescriptionRef formato = formatoDePcm(48000, 1, 16, NO);
    NSData *bytes = passarPelaFila(formato, 4);
    CFRelease(formato);
    return bytes;
}

static void respostasRuinsDePcm(void) {
    NSData *magicaErrada = [@"OBA1" dataUsingEncoding:NSUTF8StringEncoding];
    NSArray<NSArray *> *casos = @[
        @[@"pcm: assinatura errada", respostaHttp(200, magicaErrada)],
        @[@"pcm: corpo curto", respostaHttp(200, [NSData dataWithBytes:"OBP" length:3])],
        @[@"pcm: status 503", respostaHttp(503, [NSData dataWithBytes:"OBP1" length:4])],
    ];
    for (NSArray *caso in casos) {
        prepararPcm();
        respostaDoServidor = caso[1];
        buscarPcm(totalDePedidos() + 1);
        conferir([caso[0] stringByAppendingString:@": conta uma falha"], g_pcmFalhasDeBusca == 1, YES);
        conferir([caso[0] stringByAppendingString:@": não guarda nada"], [passarPelaFilaVazia() isEqualToData:blocoDePcm(4, 0)], YES);
    }
}

static void semPedidoDePcm(NSString *nome, void (^alterar)(void)) {
    prepararPcm();
    alterar();
    respostaDoServidor = respostaHttp(200, corpoDePcm(@[], 1));
    NSUInteger antes = totalDePedidos();
    fetchPcm();
    usleep(150000);
    conferir(nome, totalDePedidos() == antes, YES);
}

static void buscasDePcm(void) {
    buscaDePcmEmSequencia(YES, @"socket", @"HTTP/1.0");
    buscaDePcmEmSequencia(NO, @"rede", @"HTTP/1.1");
    trocaDePcm();
    microfoneNumGrafoProprio();
    filaDePcmAparada();
    formatosQueNaoSaoDaFila();
    quadrosInvalidosDePcm(@"pcm: bloco de tamanho ímpar", @[blocoDePcm(4, 1), blocoDePcm(5, 2), blocoDePcm(4, 3)], 4);
    quadrosInvalidosDePcm(@"pcm: bloco acima de 8192", @[blocoDePcm(4, 1), blocoDePcm(8194, 2), blocoDePcm(4, 3)], 4);
    quadrosInvalidosDePcm(@"pcm: bloco vazio", @[blocoDePcm(4, 1), blocoDePcm(0, 2), blocoDePcm(4, 3)], 4);
    respostasRuinsDePcm();
    semPedidoDePcm(@"pcm: fila com 9600 bytes não busca", ^{ encherFilaDePcm(@[blocoDePcm(4800, 1), blocoDePcm(4800, 2)], 1); });
    semPedidoDePcm(@"pcm: injeção desligada não busca", ^{ g_audioInjection = NO; });
    semPedidoDePcm(@"pcm: concessão desligada não busca", ^{ g_enabled = NO; });
}

static void contratoDoPcm(void) {
    abrirServidorUnix();
    buscasDePcm();
    unlink(socketDeAudio.fileSystemRepresentation);
    g_enabled = NO; g_continuous = NO; g_audioInjection = NO; g_originalMovieSinkRender = NULL;
}
