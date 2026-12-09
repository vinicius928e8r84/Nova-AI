#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <poll.h>
#import <netinet/in.h>
#import <arpa/inet.h>
#import "Ponte.h"
#import "Metadados.h"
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
    verificar(@"vídeo: o pedido sai com o caminho da URL pelo socket", [servidor.ultimoPedido isEqual:[@"GET " stringByAppendingString:[caminhoDoQuadro stringByAppendingString:@" HTTP/1.0"]]]);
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

static BOOL quase(id valor, double esperado, double tolerancia) {
    return [valor isKindOfClass:[NSNumber class]] && fabs([valor doubleValue] - esperado) <= tolerancia;
}

static NSDictionary *metadadosDaAmostra(CMSampleBufferRef amostra) {
    return (__bridge NSDictionary *)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
}

static NSData *jpegDaCor(CGFloat cinza) {
    CGContextRef contexto = contextoDeBitmap(160, 120);
    pintar(contexto, CGRectMake(0, 0, 160, 120), (CorDeTeste){cinza, cinza, cinza});
    return jpegDoBitmap(contexto);
}

static BOOL ehLente(NSDictionary *d, NSString *modelo, double distancia, double numeroF, double equivalente) {
    return [d[@"LensModel"] isEqual:modelo] && quase(d[@"FocalLength"], distancia, 0.001) &&
        quase(d[@"Fnumber"], numeroF, 0.001) && quase(d[@"FocalLengthIn35mmFilm"], equivalente, 0);
}

static void cenarioLentes(void) {
    NSDictionary *traseira = metadadosDeExposicao(@"iPhone10,2", @"PortTypeBack", 0.5);
    NSSet *chaves = [NSSet setWithObjects:@"ExposureTime", @"ISOSpeedRating", @"BrightnessValue", @"Fnumber", @"FocalLength", @"FocalLengthIn35mmFilm", @"LensModel", @"ExposureBiasValue", nil];
    verificar(@"lente: as oito chaves de exposição e lente, nem mais nem menos", [[NSSet setWithArray:traseira.allKeys] isEqual:chaves]);
    verificar(@"lente traseira: dupla, 3,99 mm f/1,8, 28 mm no filme de 35 mm", ehLente(traseira, @"iPhone 8 Plus back dual camera 3.99mm f/1.8", 3.99, 1.8, 28));
    verificar(@"lente traseira: sem viés de exposição", quase(traseira[@"ExposureBiasValue"], 0, 0));
    for (NSString *porta in @[@"PortTypeBackTelephoto", @"PortTypeBackAuxiliary"])
        verificar([@"lente: teleobjetiva em " stringByAppendingString:porta], ehLente(metadadosDeExposicao(@"iPhone10,2", porta, 0.5), @"iPhone 8 Plus back camera 6.6mm f/2.8", 6.6, 2.8, 56));
    verificar(@"lente frontal: 2,87 mm f/2,2", ehLente(metadadosDeExposicao(@"iPhone10,2", @"PortTypeFront", 0.5), @"iPhone 8 Plus front camera 2.87mm f/2.2", 2.87, 2.2, 32));
    verificar(@"lente: porta desconhecida cai na traseira", ehLente(metadadosDeExposicao(@"iPhone10,2", @"PortTypeOutra", 0.5), @"iPhone 8 Plus back dual camera 3.99mm f/1.8", 3.99, 1.8, 28));
    verificar(@"lente: o 8 Plus de outra região (10,5) leva os mesmos dados", [metadadosDeExposicao(@"iPhone10,5", @"PortTypeBack", 0.5) isEqual:traseira]);
    verificar(@"lente: aparelho que a pesquisa não mediu não recebe nada", metadadosDeExposicao(@"iPhone10,1", @"PortTypeBack", 0.5).count == 0 && metadadosDeExposicao(@"Mac14,2", @"PortTypeBack", 0.5).count == 0 && metadadosDeExposicao(nil, @"PortTypeBack", 0.5).count == 0);
}

static void cenarioExposicao(void) {
    NSDictionary *media = metadadosDeExposicao(@"iPhone10,2", @"PortTypeBack", 0.5);
    verificar(@"exposição: cena média, ISO 20, 1/45 s, brilho 4,5", quase(media[@"ISOSpeedRating"], 20, 0) && quase(media[@"ExposureTime"], 1.0 / 45, 0.0005) && quase(media[@"BrightnessValue"], 4.5, 0.01));
    NSDictionary *escura = metadadosDeExposicao(@"iPhone10,2", @"PortTypeBack", 0);
    verificar(@"exposição: cena escura, 1/30 s, ISO perto de 152, brilho 1", quase(escura[@"ExposureTime"], 1.0 / 30, 0.0001) && quase(escura[@"ISOSpeedRating"], 152, 2) && quase(escura[@"BrightnessValue"], 1, 0.05));
    verificar(@"exposição: luminância fora de 0 a 1 é limitada", quase(metadadosDeExposicao(@"iPhone10,2", @"PortTypeBack", 7)[@"BrightnessValue"], 8, 0.05) && quase(metadadosDeExposicao(@"iPhone10,2", @"PortTypeBack", -3)[@"BrightnessValue"], 1, 0.05));
    BOOL cresce = YES, noLimite = YES, apex = YES;
    double brilhoAntes = -100, isoAntes = 1e9;
    for (int passo = 0; passo <= 10; passo++) {
        NSDictionary *d = metadadosDeExposicao(@"iPhone10,2", @"PortTypeBack", passo / 10.0);
        double tempo = [d[@"ExposureTime"] doubleValue], iso = [d[@"ISOSpeedRating"] doubleValue], brilho = [d[@"BrightnessValue"] doubleValue];
        cresce = cresce && brilho > brilhoAntes && iso <= isoAntes;
        noLimite = noLimite && tempo >= 1.0 / 8000 - 1e-9 && tempo <= 1.0 / 30 + 1e-9 && iso >= 20 && iso <= 2000;
        apex = apex && fabs(brilho - (2 * log2(1.8) - log2(tempo) - log2(iso / 3.125))) < 0.001;
        brilhoAntes = brilho;
        isoAntes = iso;
    }
    verificar(@"exposição: do escuro ao claro, o brilho sobe e o ISO não sobe", cresce);
    verificar(@"exposição: tempo e ISO ficam nos limites do aparelho", noLimite);
    verificar(@"exposição: brilho = abertura + tempo - sensibilidade (APEX)", apex);
    CGImageSourceRef fontePreta = CGImageSourceCreateWithData((__bridge CFDataRef)jpegDaCor(0), NULL);
    CGImageSourceRef fonteBranca = CGImageSourceCreateWithData((__bridge CFDataRef)jpegDaCor(1), NULL);
    CGImageRef preta = CGImageSourceCreateImageAtIndex(fontePreta, 0, NULL);
    CGImageRef branca = CGImageSourceCreateImageAtIndex(fonteBranca, 0, NULL);
    verificar(@"luminância: preto perto de 0, branco perto de 1, sem imagem 0,5", luminanciaMediaDaImagem(preta) < 0.05 && luminanciaMediaDaImagem(branca) > 0.95 && luminanciaMediaDaImagem(NULL) == 0.5);
    CGImageRelease(preta);
    CGImageRelease(branca);
    CFRelease(fontePreta);
    CFRelease(fonteBranca);
}

@interface FluxoDoPedido : NSObject
@property (nonatomic, copy) NSString *portType;
@end

@implementation FluxoDoPedido
@end

@interface PedidoComFluxos : NSObject
@property (nonatomic, strong) NSArray *captureStreamSettings;
@end

@implementation PedidoComFluxos
@end

static PedidoComFluxos *pedidoComPorta(NSString *porta) {
    FluxoDoPedido *fluxo = [FluxoDoPedido new];
    fluxo.portType = porta;
    PedidoComFluxos *pedido = [PedidoComFluxos new];
    pedido.captureStreamSettings = @[fluxo];
    return pedido;
}

static NSDictionary *metadadosDaPrimeiraFoto(ServidorDeQuadros *servidor, NSString *aparelho, NSData *imagem, id pedido) {
    g_identificadorDoAparelho = aparelho;
    g_previewOnly = pedido != nil;
    servidor.corpo = imagem;
    OBSBridgeContext *ctx = contextoComFoto();
    EntregaFalsa *entrega = [EntregaFalsa new];
    ctx.pendingPhotoSettings = pedido;
    ctx.pendingPhotoStream = pedido ? [FluxoFalso fluxoComEntrega:entrega] : nil;
    rodarAte(ctx, ^BOOL { return pedido ? entrega.chamadas.count >= 1 : [fonte(ctx.stillSource) amostras].count >= 1; });
    NSArray *fotos = [fonte(ctx.stillSource) amostras];
    return fotos.count ? metadadosDaAmostra((__bridge CMSampleBufferRef)fotos[0]) : nil;
}

static void cenarioFotoComExposicao(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDaCor(1)];
    g_remoteQueuePortType = @"PortTypeBack";
    NSDictionary *clara = metadadosDaPrimeiraFoto(servidor, @"iPhone10,2", jpegDaCor(1), nil);
    verificar(@"foto: a amostra leva exposição e lente do 8 Plus", ehLente(clara, @"iPhone 8 Plus back dual camera 3.99mm f/1.8", 3.99, 1.8, 28) && clara[@"ExposureTime"] && clara[@"ISOSpeedRating"] && clara[@"BrightnessValue"]);
    verificar(@"foto: porta e mestre seguem como antes", [clara[@"PortType"] isEqual:@"OBSBridgeStill"] && [clara[@"SynchronizedStreamsIsMaster"] isEqual:@YES]);
    verificar(@"foto clara: ISO mínimo e tempo curto", quase(clara[@"ISOSpeedRating"], 20, 0) && [clara[@"ExposureTime"] doubleValue] < 1.0 / 200);
    NSDictionary *escura = metadadosDaPrimeiraFoto(servidor, @"iPhone10,2", jpegDaCor(0), nil);
    verificar(@"foto escura: ISO alto, brilho baixo, tempo longo", [escura[@"ISOSpeedRating"] doubleValue] > 100 && [escura[@"BrightnessValue"] doubleValue] < 2 && [escura[@"ExposureTime"] doubleValue] > 1.0 / 60);
    g_remoteQueuePortType = @"PortTypeFront";
    NSDictionary *pelaFila = metadadosDaPrimeiraFoto(servidor, @"iPhone10,2", jpegDaCor(0.5), nil);
    verificar(@"foto sem pedido: a lente segue a porta da fila remota", [pelaFila[@"LensModel"] isEqual:@"iPhone 8 Plus front camera 2.87mm f/2.2"]);
    NSDictionary *frontal = metadadosDaPrimeiraFoto(servidor, @"iPhone10,2", jpegDaCor(0.5), pedidoComPorta(@"PortTypeFront"));
    verificar(@"foto pedida na frontal: lente frontal, porta da ponte", [frontal[@"LensModel"] isEqual:@"iPhone 8 Plus front camera 2.87mm f/2.2"] && [frontal[@"PortType"] isEqual:@"OBSBridgeStill"]);
    g_remoteQueuePortType = @"PortTypeBack";
    NSDictionary *tele = metadadosDaPrimeiraFoto(servidor, @"iPhone10,2", jpegDaCor(0.5), pedidoComPorta(@"PortTypeBackTelephoto"));
    verificar(@"foto pedida na teleobjetiva: o pedido manda mais que a fila", [tele[@"LensModel"] isEqual:@"iPhone 8 Plus back camera 6.6mm f/2.8"]);
    NSDictionary *semMedida = metadadosDaPrimeiraFoto(servidor, @"Mac14,2", jpegDaCor(1), nil);
    verificar(@"foto em aparelho não medido: só porta e mestre, como antes", semMedida.count == 2 && [semMedida[@"PortType"] isEqual:@"OBSBridgeStill"]);
}

static void cenarioVideoSemExposicao(void) {
    ServidorDeQuadros *servidor = [ServidorDeQuadros noSocketUnix:caminhoDoSocket corpo:jpegDaCor(1)];
    g_identificadorDoAparelho = @"iPhone10,2";
    OBSBridgeContext *ctx = contextoComFoto();
    rodarAmostras(ctx, ^NSArray *{ return [fonte(ctx.stillSource) amostras]; }, 1);
    NSArray *videos = [fonte(ctx.videoSource) amostras];
    NSArray *fotos = [fonte(ctx.stillSource) amostras];
    NSDictionary *video = metadadosDaAmostra((__bridge CMSampleBufferRef)videos[0]);
    verificar(@"vídeo no 8 Plus: segue só com porta e mestre", servidor.pedidos > 0 && video.count == 2 && [video[@"PortType"] isEqual:@"OBSBridgeVideo"]);
    verificar(@"vídeo no 8 Plus: tamanho, formato e porta iguais", [descreverAmostra((__bridge CMSampleBufferRef)videos[0]) isEqual:descricaoEsperada(1584, 1188, '420f', @"OBSBridgeVideo")]);
    verificar(@"foto no 8 Plus: 4032 x 3024, 420f, porta, cores e giro iguais", [descreverAmostra((__bridge CMSampleBufferRef)fotos[0]) isEqual:descricaoEsperada(4032, 3024, '420f', @"OBSBridgeStill")] && coresDoBufferConferem((__bridge CMSampleBufferRef)fotos[0]));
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
    {"lentes", cenarioLentes}, {"exposicao", cenarioExposicao}, {"foto-com-exposicao", cenarioFotoComExposicao},
    {"video-sem-exposicao", cenarioVideoSemExposicao}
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
