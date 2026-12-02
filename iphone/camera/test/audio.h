#import <netinet/in.h>
#import <unistd.h>
#import <signal.h>

struct QuadroDeAudio {
    unsigned long long sequencia;
    NSUInteger declarado;
    NSUInteger real;
};

static NSString *const socketDeAudio = @"/var/tmp/.nb-audio-teste.sock";
static NSString *const tokenDeAudio = @"0123456789abcdef0123456789abcdef";
static NSData *respostaDoServidor;
static NSMutableArray<NSString *> *pedidosDoServidor;
static dispatch_semaphore_t portaoDoServidor;
static int portaTcpDeAudio;

static NSData *respostaHttp(int status, NSData *corpo) {
    NSString *cabecalho = [NSString stringWithFormat:@"HTTP/1.1 %d X\r\nContent-Length: %lu\r\nConnection: close\r\n\r\n",
        status, (unsigned long)corpo.length];
    NSMutableData *resposta = [[cabecalho dataUsingEncoding:NSUTF8StringEncoding] mutableCopy];
    [resposta appendData:corpo];
    return resposta;
}

static NSString *lerPedidoDoAudio(int cliente) {
    NSMutableData *bruto = [NSMutableData data];
    NSData *fim = [@"\r\n\r\n" dataUsingEncoding:NSUTF8StringEncoding];
    uint8_t parte[1024];
    while ([bruto rangeOfData:fim options:0 range:NSMakeRange(0, bruto.length)].location == NSNotFound) {
        ssize_t lidos = recv(cliente, parte, sizeof(parte), 0);
        if (lidos <= 0) break;
        [bruto appendBytes:parte length:(NSUInteger)lidos];
    }
    NSString *texto = [[NSString alloc] initWithData:bruto encoding:NSUTF8StringEncoding];
    return [texto componentsSeparatedByString:@"\r\n"].firstObject ?: @"";
}

static void atenderCliente(int cliente) {
    NSString *pedido = lerPedidoDoAudio(cliente);
    if (pedido.length) @synchronized(pedidosDoServidor) { [pedidosDoServidor addObject:pedido]; }
    dispatch_semaphore_t portao = portaoDoServidor;
    if (portao) dispatch_semaphore_wait(portao, DISPATCH_TIME_FOREVER);
    NSData *resposta = respostaDoServidor;
    send(cliente, resposta.bytes, resposta.length, 0);
    close(cliente);
}

static void servir(int ouvinte) {
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        int cliente;
        while ((cliente = accept(ouvinte, NULL, NULL)) >= 0)
            dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ atenderCliente(cliente); });
    });
}

static void abrirServidorUnix(void) {
    unlink(socketDeAudio.fileSystemRepresentation);
    int ouvinte = socket(AF_UNIX, SOCK_STREAM, 0);
    struct sockaddr_un endereco;
    memset(&endereco, 0, sizeof(endereco));
    endereco.sun_family = AF_UNIX;
    strlcpy(endereco.sun_path, socketDeAudio.UTF8String, sizeof(endereco.sun_path));
    bind(ouvinte, (struct sockaddr *)&endereco, sizeof(endereco));
    listen(ouvinte, 8);
    servir(ouvinte);
}

static void abrirServidorTcp(void) {
    int ouvinte = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in endereco;
    memset(&endereco, 0, sizeof(endereco));
    endereco.sin_family = AF_INET;
    endereco.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    bind(ouvinte, (struct sockaddr *)&endereco, sizeof(endereco));
    socklen_t tamanho = sizeof(endereco);
    getsockname(ouvinte, (struct sockaddr *)&endereco, &tamanho);
    portaTcpDeAudio = ntohs(endereco.sin_port);
    listen(ouvinte, 8);
    servir(ouvinte);
}

static NSData *corpoDeAudio(const struct QuadroDeAudio *quadros, NSUInteger quantidade) {
    NSMutableData *corpo = [NSMutableData dataWithBytes:"OBA1" length:4];
    for (NSUInteger i = 0; i < quantidade; i++) {
        uint8_t cabecalho[10];
        for (int byte = 0; byte < 8; byte++) cabecalho[byte] = (uint8_t)(quadros[i].sequencia >> (56 - 8 * byte));
        cabecalho[8] = (uint8_t)(quadros[i].declarado >> 8);
        cabecalho[9] = (uint8_t)quadros[i].declarado;
        [corpo appendBytes:cabecalho length:sizeof(cabecalho)];
        [corpo appendData:[NSMutableData dataWithLength:quadros[i].real]];
    }
    return corpo;
}

static NSData *pacoteDeZeros(NSUInteger tamanho) {
    return [NSMutableData dataWithLength:tamanho];
}

static void esperarAte(BOOL (^pronto)(void)) {
    for (int tentativa = 0; tentativa < 400 && !pronto(); tentativa++) usleep(5000);
}

static NSUInteger totalDePedidos(void) {
    @synchronized(pedidosDoServidor) { return pedidosDoServidor.count; }
}

static void esperarPedidos(NSUInteger quantidade) {
    esperarAte(^BOOL { return totalDePedidos() >= quantidade; });
}

static void buscarAudio(NSUInteger pedidosEsperados) {
    fetchAudio();
    esperarPedidos(pedidosEsperados);
    usleep(150000);
}

static void prepararBusca(BOOL peloSocket) {
    signal(SIGPIPE, SIG_IGN);
    if (!g_lock) g_lock = [NSRecursiveLock new];
    if (!g_audioSession) {
        NSURLSessionConfiguration *configuracao = [NSURLSessionConfiguration ephemeralSessionConfiguration];
        configuracao.timeoutIntervalForRequest = 0.7;
        configuracao.connectionProxyDictionary = @{};
        g_audioSession = [NSURLSession sessionWithConfiguration:configuracao];
    }
    g_audioPackets = [NSMutableArray new];
    g_enabled = YES; g_continuous = YES; g_faulted = NO; g_audioInjection = YES;
    g_audioSequence = 0; g_audioFetchFailures = 0;
    g_socket = peloSocket ? socketDeAudio : nil;
    g_url = peloSocket ? [NSString stringWithFormat:@"http://camera.invalid/s/%@/frame.jpg", tokenDeAudio]
        : [NSString stringWithFormat:@"http://127.0.0.1:%d/s/%@/frame.jpg", portaTcpDeAudio, tokenDeAudio];
    pedidosDoServidor = [NSMutableArray new];
    portaoDoServidor = nil;
}

static NSString *pedidoDeAudio(unsigned long long depois, NSString *protocolo) {
    return [NSString stringWithFormat:@"GET /s/%@/audio?after=%llu %@", tokenDeAudio, depois, protocolo];
}

static NSArray<NSData *> *pacotesDeZeros(NSUInteger quantidade, NSUInteger tamanho) {
    NSMutableArray *pacotes = [NSMutableArray new];
    for (NSUInteger i = 0; i < quantidade; i++) [pacotes addObject:pacoteDeZeros(tamanho)];
    return pacotes;
}

static void buscaDeAudioEmSequencia(BOOL peloSocket, NSString *transporte, NSString *protocolo) {
    prepararBusca(peloSocket);
    NSString *prefixo = [@"áudio " stringByAppendingString:transporte];
    struct QuadroDeAudio primeiros[] = {{1, 4, 4}, {2, 4, 4}, {3, 4, 4}};
    respostaDoServidor = respostaHttp(200, corpoDeAudio(primeiros, 3));
    buscarAudio(1);
    conferir([prefixo stringByAppendingString:@": pede a partir da sequência 0"], [pedidosDoServidor.firstObject isEqualToString:pedidoDeAudio(0, protocolo)], YES);
    conferir([prefixo stringByAppendingString:@": guarda os 3 pacotes"], [g_audioPackets isEqualToArray:pacotesDeZeros(3, 4)], YES);
    conferir([prefixo stringByAppendingString:@": sequência vai a 3"], g_audioSequence == 3, YES);
    struct QuadroDeAudio seguintes[] = {{3, 6, 6}, {4, 5, 5}};
    respostaDoServidor = respostaHttp(200, corpoDeAudio(seguintes, 2));
    buscarAudio(2);
    conferir([prefixo stringByAppendingString:@": pede a partir da sequência 3"], [pedidosDoServidor.lastObject isEqualToString:pedidoDeAudio(3, protocolo)], YES);
    conferir([prefixo stringByAppendingString:@": ignora a sequência repetida"], g_audioPackets.count == 4 && g_audioPackets.lastObject.length == 5, YES);
    conferir([prefixo stringByAppendingString:@": nenhuma falha"], g_audioFetchFailures == 0, YES);
}

static void buscaDeAudioComQuadroInvalido(NSString *nome, struct QuadroDeAudio *quadros, NSUInteger quantidade) {
    prepararBusca(YES);
    respostaDoServidor = respostaHttp(200, corpoDeAudio(quadros, quantidade));
    buscarAudio(1);
    conferir([nome stringByAppendingString:@": mantém só o pacote anterior"], g_audioPackets.count == 1 && g_audioSequence == 1, YES);
    conferir([nome stringByAppendingString:@": não conta falha"], g_audioFetchFailures == 0, YES);
}

static void buscaDeAudioComRespostaRuim(NSString *nome, BOOL peloSocket, NSData *resposta) {
    prepararBusca(peloSocket);
    respostaDoServidor = resposta;
    buscarAudio(1);
    conferir([nome stringByAppendingString:@": conta uma falha"], g_audioFetchFailures == 1, YES);
    conferir([nome stringByAppendingString:@": não guarda pacote"], g_audioPackets.count == 0, YES);
}

static void filaDeAudioAparada(void) {
    prepararBusca(YES);
    for (int i = 0; i < 3; i++) [g_audioPackets addObject:[NSData dataWithBytes:&i length:sizeof(i)]];
    struct QuadroDeAudio quadros[20];
    for (int i = 0; i < 20; i++) quadros[i] = (struct QuadroDeAudio){(unsigned long long)i + 1, 2, 2};
    respostaDoServidor = respostaHttp(200, corpoDeAudio(quadros, 20));
    buscarAudio(1);
    conferir(@"áudio fila: aparada em 6 pacotes", g_audioPackets.count == 6, YES);
    conferir(@"áudio fila: descarta os mais antigos", ((NSData *)g_audioPackets.firstObject).length == 2, YES);
    conferir(@"áudio fila: sequência vai a 20", g_audioSequence == 20, YES);
}

static void filaDeAudioComQuatroPedeMais(void) {
    prepararBusca(YES);
    g_audioPackets = [pacotesDeZeros(4, 2) mutableCopy];
    struct QuadroDeAudio quadros[] = {{1, 4, 4}};
    respostaDoServidor = respostaHttp(200, corpoDeAudio(quadros, 1));
    buscarAudio(1);
    conferir(@"áudio fila: com 4 pacotes busca mais um", totalDePedidos() == 1 && g_audioPackets.count == 5, YES);
}

static void semPedidoDeAudio(NSString *nome, void (^alterar)(void)) {
    prepararBusca(YES);
    alterar();
    respostaDoServidor = respostaHttp(200, corpoDeAudio(NULL, 0));
    fetchAudio();
    usleep(150000);
    conferir(nome, totalDePedidos() == 0, YES);
}

static void injecaoDesligadaDuranteABusca(void) {
    prepararBusca(YES);
    portaoDoServidor = dispatch_semaphore_create(0);
    dispatch_semaphore_t portao = portaoDoServidor;
    struct QuadroDeAudio quadros[] = {{1, 4, 4}};
    respostaDoServidor = respostaHttp(200, corpoDeAudio(quadros, 1));
    fetchAudio();
    esperarPedidos(1);
    g_audioInjection = NO;
    dispatch_semaphore_signal(portao);
    usleep(150000);
    conferir(@"áudio: injeção desligada durante a busca descarta o pacote", g_audioPackets.count == 0 && g_audioSequence == 0, YES);
}

static void buscasDeAudio(void) {
    abrirServidorUnix();
    abrirServidorTcp();
    buscaDeAudioEmSequencia(YES, @"socket", @"HTTP/1.0");
    buscaDeAudioEmSequencia(NO, @"rede", @"HTTP/1.1");
    struct QuadroDeAudio grande[] = {{1, 4, 4}, {2, 8193, 8193}, {3, 4, 4}};
    buscaDeAudioComQuadroInvalido(@"áudio: pacote acima de 8192", grande, 3);
    struct QuadroDeAudio truncado[] = {{1, 4, 4}, {2, 50, 10}};
    buscaDeAudioComQuadroInvalido(@"áudio: pacote truncado", truncado, 2);
    struct QuadroDeAudio vazio[] = {{1, 4, 4}, {2, 0, 0}, {3, 4, 4}};
    buscaDeAudioComQuadroInvalido(@"áudio: pacote de tamanho 0", vazio, 3);
    NSData *magicaErrada = [@"OBA2" dataUsingEncoding:NSUTF8StringEncoding];
    buscaDeAudioComRespostaRuim(@"áudio socket: assinatura errada", YES, respostaHttp(200, magicaErrada));
    buscaDeAudioComRespostaRuim(@"áudio socket: corpo curto", YES, respostaHttp(200, [NSData dataWithBytes:"OBA" length:3]));
    buscaDeAudioComRespostaRuim(@"áudio socket: status 404", YES, respostaHttp(404, magicaErrada));
    buscaDeAudioComRespostaRuim(@"áudio rede: status 500", NO, respostaHttp(500, magicaErrada));
    buscaDeAudioComRespostaRuim(@"áudio rede: assinatura errada", NO, respostaHttp(200, magicaErrada));
    filaDeAudioAparada();
    filaDeAudioComQuatroPedeMais();
    semPedidoDeAudio(@"áudio: fila com 5 pacotes não busca", ^{ g_audioPackets = [pacotesDeZeros(5, 2) mutableCopy]; });
    semPedidoDeAudio(@"áudio: injeção desligada não busca", ^{ g_audioInjection = NO; });
    semPedidoDeAudio(@"áudio: concessão desligada não busca", ^{ g_enabled = NO; });
    injecaoDesligadaDuranteABusca();
    unlink(socketDeAudio.fileSystemRepresentation);
}

static const uint8_t silencioDeAudio[] = {0x01, 0x18, 0x20, 0x07};
static CMSampleBufferRef amostraRecebida;
static NSUInteger chamadasDoOriginal;
static id noDeAudio;
static id grafoDeAudio;

@interface NoDeAudioDeTeste : NSObject
- (id)graph;
@end

@implementation NoDeAudioDeTeste
- (id)graph { return grafoDeAudio; }
@end

static void originalDoAudio(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    chamadasDoOriginal++;
    if (amostraRecebida) CFRelease(amostraRecebida);
    amostraRecebida = amostra ? (CMSampleBufferRef)CFRetain(amostra) : NULL;
}

static CMFormatDescriptionRef formatoDeAudio(AudioFormatID formato) {
    AudioStreamBasicDescription descricao;
    memset(&descricao, 0, sizeof(descricao));
    descricao.mSampleRate = 44100;
    descricao.mFormatID = formato;
    descricao.mChannelsPerFrame = 1;
    descricao.mFramesPerPacket = formato == kAudioFormatMPEG4AAC ? 1024 : 1;
    descricao.mBitsPerChannel = formato == kAudioFormatLinearPCM ? 16 : 0;
    descricao.mBytesPerPacket = formato == kAudioFormatLinearPCM ? 2 : 0;
    descricao.mBytesPerFrame = descricao.mBytesPerPacket;
    descricao.mFormatFlags = formato == kAudioFormatLinearPCM ? kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked : 0;
    CMFormatDescriptionRef retorno = NULL;
    CMAudioFormatDescriptionCreate(kCFAllocatorDefault, &descricao, 0, NULL, 0, NULL, NULL, &retorno);
    return retorno;
}

static CMFormatDescriptionRef formatoDeVideo(void) {
    CMFormatDescriptionRef retorno = NULL;
    CMVideoFormatDescriptionCreate(kCFAllocatorDefault, kCMVideoCodecType_H264, 640, 480, NULL, &retorno);
    return retorno;
}

static CMSampleBufferRef amostraDeAudio(CMFormatDescriptionRef formato, NSData *dados) {
    CMBlockBufferRef bloco = NULL;
    CMBlockBufferCreateWithMemoryBlock(kCFAllocatorDefault, NULL, dados.length, kCFAllocatorDefault, NULL, 0, dados.length, 0, &bloco);
    CMBlockBufferReplaceDataBytes(dados.bytes, bloco, 0, dados.length);
    CMSampleTimingInfo tempo = {CMTimeMake(1024, 44100), CMTimeMake(220500, 44100), kCMTimeInvalid};
    size_t tamanho = dados.length;
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreateReady(kCFAllocatorDefault, bloco, formato, 1, 1, &tempo, 1, &tamanho, &amostra);
    CFRelease(bloco);
    CFArrayRef anexos = CMSampleBufferGetSampleAttachmentsArray(amostra, true);
    CFMutableDictionaryRef anexo = (CFMutableDictionaryRef)CFArrayGetValueAtIndex(anexos, 0);
    CFDictionarySetValue(anexo, kCMSampleAttachmentKey_NotSync, kCFBooleanTrue);
    return amostra;
}

static NSData *bytesDaAmostra(CMSampleBufferRef amostra) {
    CMBlockBufferRef bloco = CMSampleBufferGetDataBuffer(amostra);
    size_t tamanho = CMBlockBufferGetDataLength(bloco);
    NSMutableData *bytes = [NSMutableData dataWithLength:tamanho];
    CMBlockBufferCopyDataBytes(bloco, 0, tamanho, bytes.mutableBytes);
    return bytes;
}

static BOOL anexoDeAudioCopiado(CMSampleBufferRef amostra) {
    CFArrayRef anexos = CMSampleBufferGetSampleAttachmentsArray(amostra, false);
    if (!anexos || !CFArrayGetCount(anexos)) return NO;
    CFDictionaryRef anexo = CFArrayGetValueAtIndex(anexos, 0);
    return CFDictionaryGetValue(anexo, kCMSampleAttachmentKey_NotSync) == kCFBooleanTrue;
}

static void prepararSaidaDeAudio(void) {
    if (!g_lock) g_lock = [NSRecursiveLock new];
    grafoDeAudio = [NSObject new];
    noDeAudio = [NoDeAudioDeTeste new];
    g_redirectedGraphs = [NSMutableSet setWithObject:[NSValue valueWithPointer:(__bridge const void *)grafoDeAudio]];
    g_audioPackets = [NSMutableArray new];
    g_enabled = YES; g_continuous = YES; g_faulted = NO; g_audioInjection = YES;
    g_audioReplaced = 0; g_audioDropped = 0;
    g_originalMovieSinkRender = originalDoAudio;
    chamadasDoOriginal = 0;
    if (amostraRecebida) CFRelease(amostraRecebida);
    amostraRecebida = NULL;
}

static void renderizarAudio(CMSampleBufferRef amostra) {
    bridgeMovieSinkRender(noDeAudio, @selector(renderSampleBuffer:forInput:), amostra, nil);
}

static void repasseDeAudio(NSString *nome, CMFormatDescriptionRef formato, void (^alterar)(void)) {
    prepararSaidaDeAudio();
    alterar();
    CMSampleBufferRef amostra = formato ? amostraDeAudio(formato, pacoteDeZeros(4)) : NULL;
    renderizarAudio(amostra);
    conferir([nome stringByAppendingString:@": repassa a mesma amostra"], chamadasDoOriginal == 1 && amostraRecebida == amostra, YES);
    conferir([nome stringByAppendingString:@": não conta troca nem descarte"], g_audioReplaced + g_audioDropped == 0, YES);
    if (amostra) CFRelease(amostra);
    if (formato) CFRelease(formato);
}

static void trocaDeAudio(NSString *nome, NSArray<NSData *> *fila, NSData *esperado) {
    prepararSaidaDeAudio();
    [g_audioPackets addObjectsFromArray:fila];
    CMFormatDescriptionRef formato = formatoDeAudio(kAudioFormatMPEG4AAC);
    CMSampleBufferRef amostra = amostraDeAudio(formato, pacoteDeZeros(6));
    renderizarAudio(amostra);
    conferir([nome stringByAppendingString:@": entrega uma amostra nova"], chamadasDoOriginal == 1 && amostraRecebida != amostra, YES);
    conferir([nome stringByAppendingString:@": com o pacote esperado"], [bytesDaAmostra(amostraRecebida) isEqualToData:esperado], YES);
    conferir([nome stringByAppendingString:@": mantém o tempo"], CMTimeCompare(CMSampleBufferGetPresentationTimeStamp(amostraRecebida), CMSampleBufferGetPresentationTimeStamp(amostra)) == 0, YES);
    conferir([nome stringByAppendingString:@": copia os anexos"], anexoDeAudioCopiado(amostraRecebida), YES);
    conferir([nome stringByAppendingString:@": conta uma troca"], g_audioReplaced == 1, YES);
    CFRelease(amostra);
    CFRelease(formato);
}

static void pacoteVazioNaFilaDeAudio(void) {
    prepararSaidaDeAudio();
    [g_audioPackets addObject:[NSData data]];
    CMFormatDescriptionRef formato = formatoDeAudio(kAudioFormatMPEG4AAC);
    CMSampleBufferRef amostra = amostraDeAudio(formato, pacoteDeZeros(6));
    renderizarAudio(amostra);
    conferir(@"áudio saída: pacote vazio não chega ao original", chamadasDoOriginal == 0, YES);
    conferir(@"áudio saída: pacote vazio conta descarte e nenhuma troca", g_audioDropped == 1 && g_audioReplaced == 0, YES);
    conferir(@"áudio saída: pacote vazio sai da fila", g_audioPackets.count == 0, YES);
    CFRelease(amostra);
    CFRelease(formato);
}

static void semOriginalDeAudio(void) {
    prepararSaidaDeAudio();
    g_originalMovieSinkRender = NULL;
    CMFormatDescriptionRef formato = formatoDeAudio(kAudioFormatMPEG4AAC);
    CMSampleBufferRef amostra = amostraDeAudio(formato, pacoteDeZeros(6));
    renderizarAudio(amostra);
    renderizarAudio(NULL);
    conferir(@"áudio saída: sem original não faz nada", chamadasDoOriginal == 0 && g_audioReplaced + g_audioDropped == 0, YES);
    CFRelease(amostra);
    CFRelease(formato);
}

static void saidasDeAudio(void) {
    repasseDeAudio(@"áudio saída: amostra nula", NULL, ^{});
    repasseDeAudio(@"áudio saída: vídeo", formatoDeVideo(), ^{});
    repasseDeAudio(@"áudio saída: PCM", formatoDeAudio(kAudioFormatLinearPCM), ^{});
    repasseDeAudio(@"áudio saída: injeção desligada", formatoDeAudio(kAudioFormatMPEG4AAC), ^{ g_audioInjection = NO; });
    repasseDeAudio(@"áudio saída: grafo não redirecionado", formatoDeAudio(kAudioFormatMPEG4AAC), ^{ [g_redirectedGraphs removeAllObjects]; });
    repasseDeAudio(@"áudio saída: concessão desligada", formatoDeAudio(kAudioFormatMPEG4AAC), ^{ g_enabled = NO; });
    NSData *primeiro = [NSData dataWithBytes:"\x0a\x0b\x0c" length:3];
    NSData *segundo = [NSData dataWithBytes:"\x0d\x0e" length:2];
    trocaDeAudio(@"áudio saída: com fila", @[primeiro, segundo], primeiro);
    conferir(@"áudio saída: com fila deixa o segundo pacote", g_audioPackets.count == 1 && [g_audioPackets.firstObject isEqualToData:segundo], YES);
    trocaDeAudio(@"áudio saída: fila vazia", @[], [NSData dataWithBytes:silencioDeAudio length:sizeof(silencioDeAudio)]);
    conferir(@"áudio saída: fila vazia conta um descarte", g_audioDropped == 1, YES);
    pacoteVazioNaFilaDeAudio();
    semOriginalDeAudio();
    g_enabled = NO; g_continuous = NO; g_audioInjection = NO; g_originalMovieSinkRender = NULL;
}

static void contratoDoAudio(void) {
    buscasDeAudio();
    saidasDeAudio();
}
