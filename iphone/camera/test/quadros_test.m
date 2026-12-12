#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <poll.h>
#import <netinet/in.h>
#import <arpa/inet.h>
#import "Ponte.h"
#include "quadros_apoio.h"

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

static int falhas = 0;

static void verificar(NSString *nome, BOOL ok) {
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (!ok) falhas++;
}

static NSString *const caminhoDoSocket = @"/var/tmp/.nb-quadros-teste.sock";
static NSString *const caminhoDoQuadro = @"/s/0123456789abcdef0123456789abcdef/frame.jpg";

static void prepararAmbiente(void) {
    g_lock = [NSRecursiveLock new];
    g_controlQueue = dispatch_queue_create("teste.quadros.controle", DISPATCH_QUEUE_SERIAL);
    g_enabled = YES;
    g_continuous = YES;
    g_faulted = NO;
    g_previewOnly = NO;
    g_videoInjection = NO;
    g_frameRate = 20;
    g_url = [@"http://camera.invalid" stringByAppendingString:caminhoDoQuadro];
    g_socket = caminhoDoSocket;
    g_originalPhysicalEmitSequence = registrarSequencia;
}

static OBSBridgeContext *novoContexto(void) {
    OBSBridgeContext *ctx = [OBSBridgeContext new];
    ctx.videoSource = [FonteFalsa fonteChamada:@"video"];
    ctx.masterSource = YES;
    ctx.videoConnected = YES;
    return ctx;
}

static OBSBridgeContext *contextoComFoto(void) {
    OBSBridgeContext *ctx = novoContexto();
    ctx.stillSource = [FonteFalsa fonteChamada:@"foto"];
    return ctx;
}

static FonteFalsa *fonte(id objeto) {
    return objeto;
}

static void rodarAte(OBSBridgeContext *ctx, BOOL (^condicao)(void)) {
    startProducer(ctx);
    NSDate *limite = [NSDate dateWithTimeIntervalSinceNow:8];
    while (!condicao() && [limite timeIntervalSinceNow] > 0) usleep(10000);
    pararProdutor(ctx);
}

static void rodarAmostras(OBSBridgeContext *ctx, NSArray *(^amostras)(void), NSUInteger quantidade) {
    rodarAte(ctx, ^BOOL { return amostras().count >= quantidade; });
}

static void rodarPedidos(OBSBridgeContext *ctx, ServidorDeQuadros *servidor, int pedidos) {
    rodarAte(ctx, ^BOOL { return servidor.pedidos >= pedidos; });
}

static void cenarioVideo(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.videoSource) amostras]; }, 3);
    NSArray *amostras = [fonte(ctx.videoSource) amostras];
    verificar(@"vídeo: o pedido sai com o caminho da URL e a proporção em retrato pelo socket", [servidor.ultimoPedido isEqual:[@"GET " stringByAppendingString:[caminhoDoQuadro stringByAppendingString:@"?proporcao=1188x1584 HTTP/1.0"]]]);
    verificar(@"vídeo: cada pedido atendido vira uma amostra", amostras.count >= 3 && amostras.count == g_emittedVideo);
    verificar(@"vídeo: nada de foto, gravação nem falha", g_emittedStill == 0 && g_emittedRecord == 0 && g_fetchFailures == 0);
    verificar(@"vídeo: 1584 x 1188, 420f, porta OBSBridgeVideo, mestre", [descreverAmostra((__bridge CMSampleBufferRef)amostras[0]) isEqual:descricaoEsperada(1584, 1188, '420f', @"OBSBridgeVideo")]);
    verificar(@"vídeo: os quatro cantos da imagem giram 270 graus", lumasConferem((__bridge CMSampleBufferRef)amostras[0], lumasDoVideo()));
    verificar(@"vídeo: duração de 1/20 e tempo crescente", duracaoEhUmSobre((__bridge CMSampleBufferRef)amostras[0], 20) && temposCrescem(amostras));
    verificar(@"vídeo: cores e alinhamento do buffer", coresDoBufferConferem((__bridge CMSampleBufferRef)amostras[0]));
}

static void cenarioFoto(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoComFoto();
    rodarPedidos(ctx, servidor, 6);
    NSArray *fotos = [fonte(ctx.stillSource) amostras];
    int pedidos = servidor.pedidos;
    verificar(@"foto: uma amostra de foto por pedido atendido", fotos.count >= 1 && fotos.count == g_emittedStill);
    verificar(@"foto: 4032 x 3024, 420f, porta OBSBridgeStill, mestre", [descreverAmostra((__bridge CMSampleBufferRef)fotos[0]) isEqual:descricaoEsperada(4032, 3024, '420f', @"OBSBridgeStill")]);
    verificar(@"foto: os quatro cantos da imagem giram 270 graus", lumasConferem((__bridge CMSampleBufferRef)fotos[0], lumasDoVideo()));
    verificar(@"foto: sem pedido de foto, a amostra não leva configurações", CMGetAttachment((__bridge CMSampleBufferRef)fotos[0], CFSTR("BWStillImageCaptureSettings"), NULL) == NULL);
    verificar(@"foto: a sequência sai a cada cinco quadros, a partir do primeiro", sequenciasSaemDe1Ate((pedidos + 4) / 5));
    verificar(@"foto: a sequência vai ao nó original com a saída da porta OBSBridgeStill", sequenciaUsouSaidaDaFoto(fonte(ctx.stillSource)));
    verificar(@"foto: no primeiro quadro, sequência, vídeo e foto, nessa ordem", [[eventosRegistrados() subarrayWithRange:NSMakeRange(0, 3)] isEqual:@[@"sequencia", @"video", @"foto"]]);
}

static void cenarioPrevia(void) {
    g_previewOnly = YES;
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoComFoto();
    rodarPedidos(ctx, servidor, 6);
    verificar(@"prévia: o vídeo segue", [fonte(ctx.videoSource) amostras].count >= 1);
    verificar(@"prévia: sem pedido de foto, nenhuma foto nem sequência", [fonte(ctx.stillSource) amostras].count == 0 && g_emittedStill == 0 && sequenciasRegistradas().count == 0);
}

static void cenarioFotoPedida(void) {
    g_previewOnly = YES;
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoComFoto();
    EntregaFalsa *entrega = [EntregaFalsa new];
    FluxoFalso *fluxo = [FluxoFalso fluxoComEntrega:entrega];
    NSDictionary *configuracoes = @{@"foto": @1};
    ctx.pendingPhotoSettings = configuracoes;
    ctx.pendingPhotoStream = fluxo;
    rodarAte(ctx, ^BOOL { return entrega.chamadas.count >= 1; });
    NSArray *fotos = [fonte(ctx.stillSource) amostras];
    verificar(@"foto pedida: sai uma foto só, com as configurações pedidas", fotos.count == 1 && CMGetAttachment((__bridge CMSampleBufferRef)fotos[0], CFSTR("BWStillImageCaptureSettings"), NULL) == (__bridge CFTypeRef)configuracoes);
    verificar(@"foto pedida: o pedido pendente é limpo", ctx.pendingPhotoSettings == nil && ctx.pendingPhotoStream == nil);
    verificar(@"foto pedida: sequência antes da foto, depois do vídeo", [[eventosRegistrados() subarrayWithRange:NSMakeRange(0, 3)] isEqual:@[@"video", @"sequencia", @"foto"]]);
    verificar(@"foto pedida: uma conclusão sintética no fluxo, uma vez", entrega.chamadas.count == 1 && entrega.chamadas[0] == fluxo && g_photoSyntheticCompletions == 1);
    verificar(@"foto pedida: a conclusão vem pelo menos 100 ms depois da foto", entrega.atraso >= 0.09);
}

static void cenarioGravacao(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    ctx.recordSource = [FonteFalsa fonteChamada:@"gravacao"];
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.recordSource) amostras]; }, 3);
    NSArray *gravacoes = [fonte(ctx.recordSource) amostras];
    verificar(@"gravação: uma amostra por pedido atendido", gravacoes.count >= 3 && gravacoes.count == g_emittedRecord);
    verificar(@"gravação: 1920 x 1080, 420v, porta OBSBridgeRecord, mestre", [descreverAmostra((__bridge CMSampleBufferRef)gravacoes[0]) isEqual:descricaoEsperada(1920, 1080, '420v', @"OBSBridgeRecord")]);
    verificar(@"gravação: os quatro cantos da imagem giram 270 graus", lumasConferem((__bridge CMSampleBufferRef)gravacoes[0], lumasDaGravacao()));
    verificar(@"gravação: no primeiro quadro, vídeo e depois gravação", [[eventosRegistrados() subarrayWithRange:NSMakeRange(0, 2)] isEqual:@[@"video", @"gravacao"]]);
}

static void cenarioCompressor(void) {
    g_videoInjection = YES;
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    CompressorFalso *compressor = [CompressorFalso new];
    id entrada = [NSObject new];
    ctx.recordCompressor = compressor;
    ctx.recordInput = entrada;
    rodarAmostras(ctx, ^NSArray *{ return compressor.amostras; }, 3);
    verificar(@"compressor: uma amostra por pedido atendido, com a entrada do compressor", compressor.amostras.count >= 3 && compressor.amostras.count == g_emittedRecord && compressor.entradas[0] == entrada);
    verificar(@"compressor: 1920 x 1080, 420v, porta Back, mestre", [descreverAmostra((__bridge CMSampleBufferRef)compressor.amostras[0]) isEqual:descricaoEsperada(1920, 1080, '420v', @"Back")]);
    ctx.recordCompressor = nil;
}

static void cenarioHttp(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noTCPLocalComCorpo:jpegDeQuadrantes()];
    g_socket = nil;
    g_url = [NSString stringWithFormat:@"http://127.0.0.1:%d%@", servidor.porta, caminhoDoQuadro];
    OBSBridgeContext *ctx = novoContexto();
    rodarPedidos(ctx, servidor, 3);
    NSArray *amostras = [fonte(ctx.videoSource) amostras];
    verificar(@"http: sem socket, o quadro vem pela URL", amostras.count >= 1 && [servidor.ultimoPedido hasPrefix:[@"GET " stringByAppendingString:caminhoDoQuadro]]);
    verificar(@"http: a amostra sai igual à do socket", [descreverAmostra((__bridge CMSampleBufferRef)amostras[0]) isEqual:descricaoEsperada(1584, 1188, '420f', @"OBSBridgeVideo")]);
    unsigned long antes = g_fetchFailures;
    servidor.codigo = 404;
    int pedidosAntes = servidor.pedidos;
    OBSBridgeContext *segundo = novoContexto();
    rodarPedidos(segundo, servidor, pedidosAntes + 2);
    verificar(@"http: resposta diferente de 200 conta falha e não vira amostra", g_fetchFailures - antes == servidor.pedidos - pedidosAntes && [fonte(segundo.videoSource) amostras].count == 0);
}

static void cenarioFalhas(void) {
    NSArray<CorpoDeTeste *> *corpos = corposQueFalham();
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:nil];
    for (CorpoDeTeste *corpo in corpos) {
        servidor.corpo = corpo.dados;
        servidor.codigo = corpo.codigo;
        unsigned long antes = g_fetchFailures;
        int pedidosAntes = servidor.pedidos;
        OBSBridgeContext *ctx = novoContexto();
        rodarPedidos(ctx, servidor, pedidosAntes + 2);
        verificar([@"falha: " stringByAppendingString:corpo.nome], g_fetchFailures - antes == servidor.pedidos - pedidosAntes && [fonte(ctx.videoSource) amostras].count == 0);
    }
    servidor.codigo = 200;
    servidor.corpo = jpegLiso(4096, 3072);
    OBSBridgeContext *aceito = novoContexto();
    rodarAte(aceito, ^BOOL { return [fonte(aceito.videoSource) amostras].count >= 1; });
    verificar(@"falha: 4096 x 3072 ainda é aceito", [fonte(aceito.videoSource) amostras].count >= 1);
}

static void cenarioSemConcessao(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    rodarPedidos(ctx, servidor, 2);
    g_enabled = NO;
    startProducer(novoContexto());
    int pedidos = servidor.pedidos;
    NSUInteger amostras = [fonte(ctx.videoSource) amostras].count;
    usleep(300000);
    verificar(@"sem concessão: o produtor parado não pede mais quadros", servidor.pedidos == pedidos && [fonte(ctx.videoSource) amostras].count == amostras);
}

static void cenarioSemConcessaoNoMeio(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    startProducer(ctx);
    while (servidor.pedidos < 2) usleep(10000);
    g_enabled = NO;
    usleep(200000);
    int pedidos = servidor.pedidos;
    NSUInteger amostras = [fonte(ctx.videoSource) amostras].count;
    usleep(300000);
    pararProdutor(ctx);
    verificar(@"concessão perdida: o produtor para de pedir e de emitir", servidor.pedidos == pedidos && [fonte(ctx.videoSource) amostras].count == amostras && g_emittedVideo == amostras);
}

static void cenarioSemMestre(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    ctx.masterSource = NO;
    startProducer(ctx);
    usleep(400000);
    pararProdutor(ctx);
    verificar(@"sem fonte mestre: nenhum pedido e nenhuma amostra", servidor.pedidos == 0 && [fonte(ctx.videoSource) amostras].count == 0 && g_fetchFailures == 0);
}

static void cenarioPartida(void) {
    OBSBridgeContext *ctx = novoContexto();
    ctx.masterSource = NO;
    ctx.videoConnected = NO;
    startProducer(ctx);
    verificar(@"partida: sem vídeo conectado, não parte", !ctx.running && ctx.timer == nil);
    ctx.videoConnected = YES;
    ctx.graph = [GrafoFalso grafoDaCamera];
    startProducer(ctx);
    verificar(@"partida: grafo da Câmera pede foto e metadados conectados", !ctx.running);
    ctx.stillConnected = YES;
    startProducer(ctx);
    verificar(@"partida: grafo da Câmera sem metadados não parte", !ctx.running);
    g_enabled = NO;
    ctx.metadataConnected = YES;
    startProducer(ctx);
    verificar(@"partida: sem concessão não parte", !ctx.running && ctx.timer == nil);
    g_enabled = YES;
    startProducer(ctx);
    verificar(@"partida: com tudo conectado e concessão, parte", ctx.running && ctx.timer != nil);
    verificar(@"partida: copia URL, socket e quadros por segundo da configuração", [ctx.url isEqual:g_url] && [ctx.socket isEqual:g_socket] && ctx.frameRate == g_frameRate);
    verificar(@"partida: monta a fila dos quadros, o contexto de imagem e o espaço de cor", configuracaoDoProdutorConfere(ctx));
    dispatch_source_t timer = ctx.timer;
    startProducer(ctx);
    verificar(@"partida: já em execução, não monta de novo", ctx.timer == timer);
    pararProdutor(ctx);
    OBSBridgeContext *outro = novoContexto();
    outro.masterSource = NO;
    outro.graph = [GrafoFalso grafoQualquer];
    startProducer(outro);
    verificar(@"partida: grafo que não é da Câmera parte só com o vídeo", outro.running);
    pararProdutor(outro);
}

static BOOL tamanhoIgual(TamanhoDeSaida tamanho, size_t largura, size_t altura) {
    return tamanho.largura == largura && tamanho.altura == altura;
}

static TamanhoDeSaida tam(size_t largura, size_t altura) {
    return (TamanhoDeSaida){largura, altura};
}

static void conferirFormatoDeVideo(void) {
    verificar(@"tabela: 16:9 e 1,5 ou mais é modo vídeo, 4:3 não", formatoEhDeVideo(tam(1920, 1080)) && formatoEhDeVideo(tam(1080, 1920)) && formatoEhDeVideo(tam(1280, 720)) && formatoEhDeVideo(tam(1920, 1088)) && !formatoEhDeVideo(tam(1584, 1188)) && !formatoEhDeVideo(tam(1440, 1080)) && !formatoEhDeVideo(tam(640, 480)) && !formatoEhDeVideo(tam(0, 0)));
}

static void conferirRotacaoEProporcao(void) {
    verificar(@"tabela: o formato pedido em paisagem gira 270, em retrato não gira", rotacaoDaSaida(tam(1584, 1188)) == 270 && rotacaoDaSaida(tam(1920, 1080)) == 270 && rotacaoDaSaida(tam(1080, 1920)) == 0 && rotacaoDaSaida(tam(720, 1280)) == 0 && rotacaoDaSaida(tam(480, 480)) == 270);
    verificar(@"tabela: a proporção pedida ao Mac é sempre em retrato", tamanhoIgual(proporcaoDoQuadroPedido(tam(1584, 1188)), 1188, 1584) && tamanhoIgual(proporcaoDoQuadroPedido(tam(1920, 1080)), 1080, 1920) && tamanhoIgual(proporcaoDoQuadroPedido(tam(1080, 1920)), 1080, 1920));
    verificar(@"tabela: a consulta leva a proporção", [consultaDaProporcao(proporcaoDoQuadroPedido(tam(1584, 1188))) isEqual:@"proporcao=1188x1584"]);
}

static void conferirTabelaDaFotoEDaGravacao(void) {
    verificar(@"tabela: foto traseira 4032 x 3024", tamanhoIgual(tamanhoDaFoto(@"PortTypeBack", NO), 4032, 3024));
    verificar(@"tabela: foto frontal 3088 x 2320", tamanhoIgual(tamanhoDaFoto(@"PortTypeFront", NO), 3088, 2320));
    verificar(@"tabela: foto sem porta conhecida usa a traseira", tamanhoIgual(tamanhoDaFoto(nil, NO), 4032, 3024) && tamanhoIgual(tamanhoDaFoto(@"OBSBridgeStill", NO), 4032, 3024));
    verificar(@"tabela: foto em modo vídeo, traseira 3520 x 1980 e frontal 3840 x 2160", tamanhoIgual(tamanhoDaFoto(@"PortTypeBack", YES), 3520, 1980) && tamanhoIgual(tamanhoDaFoto(@"PortTypeFront", YES), 3840, 2160));
    verificar(@"tabela: gravação 1920 x 1080 nas duas câmeras", tamanhoIgual(tamanhoDaGravacao(@"PortTypeBack"), 1920, 1080) && tamanhoIgual(tamanhoDaGravacao(@"PortTypeFront"), 1920, 1080));
}

static void conferirTabelaDaPrevia(void) {
    verificar(@"tabela: prévia sem formato do app, traseira 1584 x 1188", tamanhoIgual(tamanhoDaPrevia(@"PortTypeBack", tam(0, 0)), 1584, 1188));
    verificar(@"tabela: prévia sem formato do app, frontal 1440 x 1080", tamanhoIgual(tamanhoDaPrevia(@"PortTypeFront", tam(0, 0)), 1440, 1080));
    verificar(@"tabela: prévia segue o formato que o app pede", tamanhoIgual(tamanhoDaPrevia(@"PortTypeFront", tam(640, 480)), 640, 480) && tamanhoIgual(tamanhoDaPrevia(@"PortTypeBack", tam(1280, 720)), 1280, 720));
    verificar(@"tabela: prévia fora dos limites volta ao padrão da câmera", tamanhoIgual(tamanhoDaPrevia(@"PortTypeBack", tam(4097, 1080)), 1584, 1188) && tamanhoIgual(tamanhoDaPrevia(@"PortTypeFront", tam(319, 240)), 1440, 1080));
}

static void conferirPortasDaTabela(void) {
    verificar(@"tabela: só a porta frontal é frontal", portaEhFrontal(@"PortTypeFront") && !portaEhFrontal(@"PortTypeBack") && !portaEhFrontal(nil));
    verificar(@"tabela: câmera desconhecida vira traseira", [portaDaCameraOuTraseira(@"PortTypeFront") isEqual:@"PortTypeFront"] && [portaDaCameraOuTraseira(@"PortTypeBackTelephoto") isEqual:@"PortTypeBack"] && [portaDaCameraOuTraseira(nil) isEqual:@"PortTypeBack"]);
}

static void cenarioTabelaDeTamanhos(void) {
    conferirTabelaDaFotoEDaGravacao();
    conferirTabelaDaPrevia();
    conferirPortasDaTabela();
    conferirFormatoDeVideo();
    conferirRotacaoEProporcao();
}

static OBSBridgeContext *contextoFrontal(void) {
    OBSBridgeContext *ctx = novoContexto();
    ctx.portaDaCamera = @"PortTypeFront";
    return ctx;
}

static void cenarioFrontalVideo(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoFrontal();
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.videoSource) amostras]; }, 3);
    NSArray *amostras = [fonte(ctx.videoSource) amostras];
    verificar(@"frontal vídeo: 1440 x 1080, 420f, porta OBSBridgeVideo, última porta frontal", amostras.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)amostras[0]) isEqual:descricaoEsperadaDaCamera(1440, 1080, '420f', @"OBSBridgeVideo", @"PortTypeFront")]);
    verificar(@"frontal vídeo: sem falha de quadro", g_fetchFailures == 0);
}

static void cenarioFrontalVideoNoTamanhoDoApp(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoFrontal();
    ctx.videoWidth = 640;
    ctx.videoHeight = 480;
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.videoSource) amostras]; }, 3);
    NSArray *amostras = [fonte(ctx.videoSource) amostras];
    verificar(@"frontal vídeo: o tamanho que o app pede vale sobre o padrão", amostras.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)amostras[0]) isEqual:descricaoEsperadaDaCamera(640, 480, '420f', @"OBSBridgeVideo", @"PortTypeFront")]);
}

static void cenarioFrontalFoto(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoFrontal();
    ctx.stillSource = [FonteFalsa fonteChamada:@"foto"];
    rodarPedidos(ctx, servidor, 6);
    NSArray *fotos = [fonte(ctx.stillSource) amostras];
    verificar(@"frontal foto: 3088 x 2320, 420f, porta OBSBridgeStill, última porta frontal", fotos.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)fotos[0]) isEqual:descricaoEsperadaDaCamera(3088, 2320, '420f', @"OBSBridgeStill", @"PortTypeFront")]);
    verificar(@"frontal foto: os quatro cantos giram como na traseira", fotos.count >= 1 && lumasConferem((__bridge CMSampleBufferRef)fotos[0], lumasDoVideo()));
}

static void cenarioProporcaoPedida(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *emVideo = novoContexto();
    emVideo.videoWidth = 1920;
    emVideo.videoHeight = 1080;
    rodarPedidos(emVideo, servidor, 2);
    verificar(@"proporção: prévia 16:9 pede 1080x1920", [servidor.ultimoPedido hasSuffix:@"?proporcao=1080x1920 HTTP/1.0"]);
    OBSBridgeContext *emFoto = novoContexto();
    int antes = servidor.pedidos;
    rodarPedidos(emFoto, servidor, antes + 2);
    verificar(@"proporção: prévia 4:3 pede 1188x1584", [servidor.ultimoPedido hasSuffix:@"?proporcao=1188x1584 HTTP/1.0"]);
    OBSBridgeContext *gravando = novoContexto();
    gravando.recordSource = [FonteFalsa fonteChamada:@"gravacao"];
    antes = servidor.pedidos;
    rodarPedidos(gravando, servidor, antes + 2);
    verificar(@"proporção: gravando pede 1080x1920, mesmo com a prévia em 4:3", [servidor.ultimoPedido hasSuffix:@"?proporcao=1080x1920 HTTP/1.0"]);
}

static void cenarioFotoEmModoVideo(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoComFoto();
    ctx.videoWidth = 1920;
    ctx.videoHeight = 1080;
    rodarPedidos(ctx, servidor, 6);
    NSArray *fotos = [fonte(ctx.stillSource) amostras];
    verificar(@"foto em modo vídeo: traseira 3520 x 1980, 420f", fotos.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)fotos[0]) isEqual:descricaoEsperada(3520, 1980, '420f', @"OBSBridgeStill")]);
    verificar(@"foto em modo vídeo: o vídeo segue o formato do app, 1920 x 1080", [descreverAmostra((__bridge CMSampleBufferRef)[fonte(ctx.videoSource) amostras][0]) isEqual:descricaoEsperada(1920, 1080, '420f', @"OBSBridgeVideo")]);
    OBSBridgeContext *frontal = contextoFrontal();
    frontal.stillSource = [FonteFalsa fonteChamada:@"foto"];
    frontal.videoWidth = 1920;
    frontal.videoHeight = 1080;
    rodarPedidos(frontal, servidor, servidor.pedidos + 6);
    NSArray *fotosDaFrontal = [fonte(frontal.stillSource) amostras];
    verificar(@"foto em modo vídeo: frontal 3840 x 2160, 420f, última porta frontal", fotosDaFrontal.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)fotosDaFrontal[0]) isEqual:descricaoEsperadaDaCamera(3840, 2160, '420f', @"OBSBridgeStill", @"PortTypeFront")]);
}

static void cenarioPreviaEmRetrato(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = novoContexto();
    ctx.videoWidth = 720;
    ctx.videoHeight = 1280;
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.videoSource) amostras]; }, 3);
    NSArray *amostras = [fonte(ctx.videoSource) amostras];
    verificar(@"prévia em retrato: 720 x 1280 sem girar, pede 720x1280", amostras.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)amostras[0]) isEqual:descricaoEsperada(720, 1280, '420f', @"OBSBridgeVideo")] && [servidor.ultimoPedido hasSuffix:@"?proporcao=720x1280 HTTP/1.0"]);
    verificar(@"prévia em retrato: sem girar os quatro cantos ficam onde estavam", lumasConferem((__bridge CMSampleBufferRef)amostras[0], lumasSemGirar()));
}

static void cenarioFrontalGravacao(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoFrontal();
    ctx.recordSource = [FonteFalsa fonteChamada:@"gravacao"];
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.recordSource) amostras]; }, 3);
    NSArray *gravacoes = [fonte(ctx.recordSource) amostras];
    verificar(@"frontal gravação: 1920 x 1080, 420v, porta OBSBridgeRecord, última porta frontal", gravacoes.count >= 1 && [descreverAmostra((__bridge CMSampleBufferRef)gravacoes[0]) isEqual:descricaoEsperadaDaCamera(1920, 1080, '420v', @"OBSBridgeRecord", @"PortTypeFront")]);
}

static NSDictionary *metadadosDe(id amostra) {
    return (__bridge NSDictionary *)CMGetAttachment((__bridge CMSampleBufferRef)amostra, CFSTR("MetadataDictionary"), NULL);
}

static BOOL exposicaoPlausivel(NSDictionary *metadados) {
    double tempo = [metadados[@"ExposureTime"] doubleValue], iso = [metadados[@"ISOSpeedRating"] doubleValue];
    BOOL tempoOk = tempo >= 1.0 / 8000 && tempo <= 1.0 / 30 + 1e-9;
    return tempoOk && iso >= 20 && iso <= 2000 && [metadados[@"BrightnessValue"] isKindOfClass:[NSNumber class]];
}

static void cenarioFotoComExposicao(void) {
    g_identificadorDoAparelho = @"iPhone10,2";
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoComFoto();
    rodarPedidos(ctx, servidor, 3);
    NSDictionary *foto = metadadosDe([fonte(ctx.stillSource) amostras].firstObject);
    verificar(@"foto com exposição: no 8 Plus, traseira 3,99 mm f/1,8", [foto[@"Fnumber"] isEqual:@1.8] && [foto[@"FocalLength"] isEqual:@3.99]);
    verificar(@"foto com exposição: tempo, ISO e brilho dentro dos limites do aparelho", exposicaoPlausivel(foto));
    verificar(@"foto com exposição: a porta segue OBSBridgeStill, mestre", [foto[@"PortType"] isEqual:@"OBSBridgeStill"] && [foto[@"SynchronizedStreamsIsMaster"] isEqual:@YES]);
    verificar(@"foto com exposição: o vídeo não leva exposição nem lente", !metadadosDe([fonte(ctx.videoSource) amostras].firstObject)[@"ExposureTime"] && !metadadosDe([fonte(ctx.videoSource) amostras].firstObject)[@"Fnumber"]);
}

static void cenarioFrontalFotoComExposicao(void) {
    g_identificadorDoAparelho = @"iPhone10,5";
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoFrontal();
    ctx.stillSource = [FonteFalsa fonteChamada:@"foto"];
    rodarPedidos(ctx, servidor, 3);
    NSDictionary *foto = metadadosDe([fonte(ctx.stillSource) amostras].firstObject);
    verificar(@"frontal foto com exposição: no 8 Plus, 2,87 mm f/2,2", [foto[@"Fnumber"] isEqual:@2.2] && [foto[@"FocalLength"] isEqual:@2.87]);
    verificar(@"frontal foto com exposição: tempo, ISO e brilho dentro dos limites do aparelho", exposicaoPlausivel(foto));
}

static void cenarioFotoSemAparelhoMedido(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDeQuadrantes()];
    OBSBridgeContext *ctx = contextoComFoto();
    rodarPedidos(ctx, servidor, 3);
    NSDictionary *foto = metadadosDe([fonte(ctx.stillSource) amostras].firstObject);
    verificar(@"foto sem aparelho medido: só porta e mestre, como antes", [foto isEqual:@{@"PortType":@"OBSBridgeStill", @"SynchronizedStreamsIsMaster":@YES}]);
}

struct Cenario {
    const char *nome;
    void (*roda)(void);
};

static const struct Cenario cenarios[] = {
    {"video", cenarioVideo}, {"foto", cenarioFoto}, {"previa", cenarioPrevia},
    {"foto-pedida", cenarioFotoPedida}, {"gravacao", cenarioGravacao}, {"compressor", cenarioCompressor},
    {"http", cenarioHttp}, {"falhas", cenarioFalhas}, {"sem-concessao", cenarioSemConcessao},
    {"concessao-perdida", cenarioSemConcessaoNoMeio}, {"sem-mestre", cenarioSemMestre}, {"partida", cenarioPartida},
    {"tabela-de-tamanhos", cenarioTabelaDeTamanhos}, {"frontal-video", cenarioFrontalVideo},
    {"frontal-video-do-app", cenarioFrontalVideoNoTamanhoDoApp}, {"frontal-foto", cenarioFrontalFoto},
    {"frontal-gravacao", cenarioFrontalGravacao}, {"proporcao-pedida", cenarioProporcaoPedida},
    {"foto-em-modo-video", cenarioFotoEmModoVideo}, {"previa-em-retrato", cenarioPreviaEmRetrato},
    {"foto-com-exposicao", cenarioFotoComExposicao}, {"frontal-foto-com-exposicao", cenarioFrontalFotoComExposicao},
    {"foto-sem-aparelho-medido", cenarioFotoSemAparelhoMedido}
};

static int rodarCenario(const char *nome) {
    for (size_t i = 0; i < sizeof(cenarios) / sizeof(cenarios[0]); i++) {
        if (strcmp(cenarios[i].nome, nome)) continue;
        prepararAmbiente();
        cenarios[i].roda();
        unlink(caminhoDoSocket.UTF8String);
        return falhas ? 1 : 0;
    }
    return 2;
}

static int rodarTodos(NSString *executavel) {
    int reprovados = 0;
    for (size_t i = 0; i < sizeof(cenarios) / sizeof(cenarios[0]); i++) {
        printf("-- %s\n", cenarios[i].nome);
        fflush(stdout);
        reprovados += executarEmProcesso(executavel, @(cenarios[i].nome)) != 0;
    }
    printf(reprovados ? "QUADROS: %d CENARIOS COM FALHA\n" : "QUADROS: TODOS OS TESTES PASSARAM\n", reprovados);
    return reprovados ? 1 : 0;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc == 2) return rodarCenario(argv[1]);
        return rodarTodos(NSBundle.mainBundle.executablePath);
    }
}
