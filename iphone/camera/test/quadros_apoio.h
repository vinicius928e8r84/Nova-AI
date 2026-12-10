static NSMutableArray<NSString *> *eventos;
static NSMutableArray<NSNumber *> *sequencias;
static NSMutableArray *saidasDaSequencia;
static NSMutableSet<NSString *> *filasDaSequencia;
static NSString *seletorDaSequencia;
static NSDate *instanteDaFoto;

static void registrarEvento(NSString *nome) {
    @synchronized([NSProcessInfo processInfo]) {
        if (!eventos) eventos = [NSMutableArray new];
        [eventos addObject:nome];
    }
}

static NSArray<NSString *> *eventosRegistrados(void) {
    @synchronized([NSProcessInfo processInfo]) {
        return [eventos copy];
    }
}

static BOOL primeirasOcorrenciasSao(NSArray<NSString *> *esperadas) {
    NSMutableArray<NSString *> *ordem = [NSMutableArray new];
    for (NSString *evento in eventosRegistrados())
        if (![ordem containsObject:evento]) [ordem addObject:evento];
    return ordem.count >= esperadas.count && [[ordem subarrayWithRange:NSMakeRange(0, esperadas.count)] isEqual:esperadas];
}

static void registrarSequencia(id saida, SEL seletor, long long numero) {
    registrarEvento(@"sequencia");
    @synchronized([NSProcessInfo processInfo]) {
        if (!sequencias) { sequencias = [NSMutableArray new]; saidasDaSequencia = [NSMutableArray new]; filasDaSequencia = [NSMutableSet new]; }
        [sequencias addObject:@(numero)];
        [filasDaSequencia addObject:@(dispatch_queue_get_label(DISPATCH_CURRENT_QUEUE_LABEL))];
        [saidasDaSequencia addObject:saida];
        seletorDaSequencia = NSStringFromSelector(seletor);
    }
}

static NSArray<NSNumber *> *sequenciasRegistradas(void) {
    @synchronized([NSProcessInfo processInfo]) {
        return [sequencias copy] ?: @[];
    }
}

static BOOL sequenciasSaemDe1Ate(int ultimo) {
    NSMutableArray *esperadas = [NSMutableArray new];
    for (int i = 1; i <= ultimo; i++) [esperadas addObject:@(i)];
    return [sequenciasRegistradas() isEqual:esperadas];
}

@interface FonteFalsa : NSObject
@property (nonatomic, copy) NSString *nome;
@property (nonatomic, strong) NSMutableArray *recebidas;
@property (nonatomic, strong) id saida;
@property (nonatomic, copy) NSString *portaPedida;
@property (atomic) useconds_t atrasoDaEntrega;
@property (nonatomic, strong) NSMutableArray<NSNumber *> *idades;
+ (instancetype)fonteChamada:(NSString *)nome;
- (NSArray *)amostras;
- (NSArray<NSNumber *> *)idadesNaChegada;
- (void)processBuffer:(CMSampleBufferRef)amostra;
- (id)outputForPortType:(id)porta;
@end

@implementation FonteFalsa
+ (instancetype)fonteChamada:(NSString *)nome {
    FonteFalsa *fonte = [self new];
    fonte.nome = nome;
    fonte.recebidas = [NSMutableArray new];
    fonte.idades = [NSMutableArray new];
    fonte.saida = [NSObject new];
    return fonte;
}

- (NSArray *)amostras {
    @synchronized(self) {
        return [self.recebidas copy];
    }
}

- (NSArray<NSNumber *> *)idadesNaChegada {
    @synchronized(self) {
        return [self.idades copy];
    }
}

- (void)processBuffer:(CMSampleBufferRef)amostra {
    registrarEvento(self.nome);
    CMTime idade = CMTimeSubtract(CMClockGetTime(CMClockGetHostTimeClock()), CMSampleBufferGetPresentationTimeStamp(amostra));
    @synchronized(self) {
        [self.recebidas addObject:(__bridge id)amostra];
        [self.idades addObject:@(CMTimeGetSeconds(idade))];
    }
    if (self.atrasoDaEntrega) usleep(self.atrasoDaEntrega);
    if ([self.nome isEqual:@"foto"] && !instanteDaFoto) instanteDaFoto = [NSDate date];
}

- (id)outputForPortType:(id)porta {
    self.portaPedida = porta;
    return self.saida;
}
@end

static BOOL sequenciaUsouSaidaDaFoto(FonteFalsa *fonteDaFoto) {
    NSString *seletor = @"emitStillImageReferenceFrameBracketedCaptureSequenceNumberMessageWithSequenceNumber:";
    BOOL saidaCerta = saidasDaSequencia.count > 0 && saidasDaSequencia[0] == fonteDaFoto.saida;
    return saidaCerta && [fonteDaFoto.portaPedida isEqual:@"OBSBridgeStill"] && [seletorDaSequencia isEqual:seletor];
}

@interface CompressorFalso : NSObject
@property (nonatomic, strong) NSMutableArray *amostras;
@property (nonatomic, strong) NSMutableArray *entradas;
- (void)renderSampleBuffer:(CMSampleBufferRef)amostra forInput:(id)entrada;
@end

@implementation CompressorFalso
- (instancetype)init {
    self = [super init];
    _amostras = [NSMutableArray new];
    _entradas = [NSMutableArray new];
    return self;
}

- (void)renderSampleBuffer:(CMSampleBufferRef)amostra forInput:(id)entrada {
    @synchronized(self) {
        [self.amostras addObject:(__bridge id)amostra];
        [self.entradas addObject:entrada];
    }
}
@end

@interface EntregaFalsa : NSObject
@property (nonatomic, strong) NSMutableArray *chamadas;
@property (nonatomic) NSTimeInterval atraso;
- (void)captureStreamDidCompleteStillImageCapture:(id)fluxo;
@end

@implementation EntregaFalsa
- (instancetype)init {
    self = [super init];
    _chamadas = [NSMutableArray new];
    return self;
}

- (void)captureStreamDidCompleteStillImageCapture:(id)fluxo {
    self.atraso = -[instanteDaFoto timeIntervalSinceNow];
    @synchronized(self) {
        [self.chamadas addObject:fluxo];
    }
}
@end

@interface FluxoFalso : NSObject
@property (nonatomic, strong) id entrega;
+ (instancetype)fluxoComEntrega:(id)entrega;
- (id)stillImageCaptureDelegate;
@end

@implementation FluxoFalso
+ (instancetype)fluxoComEntrega:(id)entrega {
    FluxoFalso *fluxo = [self new];
    fluxo.entrega = entrega;
    return fluxo;
}

- (id)stillImageCaptureDelegate {
    return self.entrega;
}
@end

@interface GrafoFalso : NSObject
@property (nonatomic, copy) NSString *identificador;
+ (instancetype)grafoDaCamera;
+ (instancetype)grafoQualquer;
- (id)applicationID;
@end

@implementation GrafoFalso
+ (instancetype)grafoDaCamera {
    GrafoFalso *grafo = [self new];
    grafo.identificador = kCameraApp;
    return grafo;
}

+ (instancetype)grafoQualquer {
    GrafoFalso *grafo = [self new];
    grafo.identificador = @"teste.outro";
    return grafo;
}

- (id)applicationID {
    return self.identificador;
}
@end

@interface CorpoDeTeste : NSObject
@property (nonatomic, copy) NSString *nome;
@property (nonatomic, copy) NSData *dados;
@property (nonatomic) int codigo;
+ (instancetype)corpoChamado:(NSString *)nome dados:(NSData *)dados codigo:(int)codigo;
@end

@implementation CorpoDeTeste
+ (instancetype)corpoChamado:(NSString *)nome dados:(NSData *)dados codigo:(int)codigo {
    CorpoDeTeste *corpo = [self new];
    corpo.nome = nome;
    corpo.dados = dados;
    corpo.codigo = codigo;
    return corpo;
}
@end

typedef struct { CGFloat vermelho, verde, azul; } CorDeTeste;

static NSData *jpegDeImagem(CGImageRef imagem) {
    NSMutableData *dados = [NSMutableData data];
    CGImageDestinationRef destino = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)dados, CFSTR("public.jpeg"), 1, NULL);
    NSDictionary *opcoes = @{(id)kCGImageDestinationLossyCompressionQuality: @1.0};
    CGImageDestinationAddImage(destino, imagem, (__bridge CFDictionaryRef)opcoes);
    CGImageDestinationFinalize(destino);
    CFRelease(destino);
    return dados;
}

static CGContextRef contextoDeBitmap(size_t largura, size_t altura) {
    CGColorSpaceRef espaco = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef contexto = CGBitmapContextCreate(NULL, largura, altura, 8, 0, espaco, (CGBitmapInfo)kCGImageAlphaNoneSkipLast);
    CGColorSpaceRelease(espaco);
    return contexto;
}

static void pintar(CGContextRef contexto, CGRect area, CorDeTeste cor) {
    CGContextSetRGBFillColor(contexto, cor.vermelho, cor.verde, cor.azul, 1);
    CGContextFillRect(contexto, area);
}

static NSData *jpegDoBitmap(CGContextRef contexto) {
    CGImageRef imagem = CGBitmapContextCreateImage(contexto);
    NSData *dados = jpegDeImagem(imagem);
    CGImageRelease(imagem);
    CGContextRelease(contexto);
    return dados;
}

static NSData *jpegDeQuadrantes(void) {
    CGContextRef contexto = contextoDeBitmap(160, 120);
    pintar(contexto, CGRectMake(0, 60, 80, 60), (CorDeTeste){1, 0, 0});
    pintar(contexto, CGRectMake(80, 60, 80, 60), (CorDeTeste){0, 1, 0});
    pintar(contexto, CGRectMake(0, 0, 80, 60), (CorDeTeste){0, 0, 1});
    pintar(contexto, CGRectMake(80, 0, 80, 60), (CorDeTeste){1, 1, 1});
    return jpegDoBitmap(contexto);
}

static NSData *jpegLiso(size_t largura, size_t altura) {
    CGContextRef contexto = contextoDeBitmap(largura, altura);
    pintar(contexto, CGRectMake(0, 0, largura, altura), (CorDeTeste){0.5, 0.5, 0.5});
    return jpegDoBitmap(contexto);
}

static NSData *jpegComSobra(NSUInteger total) {
    NSMutableData *dados = [jpegDeQuadrantes() mutableCopy];
    dados.length = total;
    return dados;
}

static NSData *semMarcaDeJPEG(void) {
    NSMutableData *dados = [jpegDeQuadrantes() mutableCopy];
    ((uint8_t *)dados.mutableBytes)[0] = 0;
    return dados;
}

static NSArray<CorpoDeTeste *> *corposQueFalham(void) {
    NSData *valido = jpegDeQuadrantes();
    return @[
        [CorpoDeTeste corpoChamado:@"resposta 404" dados:valido codigo:404],
        [CorpoDeTeste corpoChamado:@"texto no lugar da imagem" dados:[@"nao e uma imagem" dataUsingEncoding:NSUTF8StringEncoding] codigo:200],
        [CorpoDeTeste corpoChamado:@"menos de 4 bytes" dados:[NSData dataWithBytes:"\xff\xd8\xff" length:3] codigo:200],
        [CorpoDeTeste corpoChamado:@"sem a marca de início" dados:semMarcaDeJPEG() codigo:200],
        [CorpoDeTeste corpoChamado:@"largura acima de 4096" dados:jpegLiso(4097, 2) codigo:200],
        [CorpoDeTeste corpoChamado:@"altura acima de 4096" dados:jpegLiso(2, 4097) codigo:200],
        [CorpoDeTeste corpoChamado:@"mais de 2 MB" dados:jpegComSobra(2 * 1024 * 1024 + 1) codigo:200]
    ];
}

static void enviarTudo(int conexao, NSData *dados) {
    const uint8_t *bytes = dados.bytes;
    NSUInteger enviados = 0;
    while (enviados < dados.length) {
        ssize_t n = send(conexao, bytes + enviados, dados.length - enviados, 0);
        if (n <= 0) return;
        enviados += (NSUInteger)n;
    }
}

@interface ServidorDeQuadros : NSObject
@property (atomic) int pedidos;
@property (atomic, copy) NSString *ultimoPedido;
@property (atomic, copy) NSData *corpo;
@property (atomic) int codigo;
@property (atomic) useconds_t atrasoDaResposta;
@property (nonatomic) int porta;
@property (nonatomic) int escuta;
+ (instancetype)noSocketUnix:(NSString *)caminho corpo:(NSData *)corpo;
+ (instancetype)noTCPLocalComCorpo:(NSData *)corpo;
@end

@implementation ServidorDeQuadros
+ (instancetype)noSocketUnix:(NSString *)caminho corpo:(NSData *)corpo {
    ServidorDeQuadros *servidor = [self new];
    struct sockaddr_un endereco;
    memset(&endereco, 0, sizeof(endereco));
    endereco.sun_family = AF_UNIX;
    strlcpy(endereco.sun_path, caminho.UTF8String, sizeof(endereco.sun_path));
    unlink(caminho.UTF8String);
    servidor.escuta = socket(AF_UNIX, SOCK_STREAM, 0);
    bind(servidor.escuta, (struct sockaddr *)&endereco, sizeof(endereco));
    [servidor iniciarComCorpo:corpo];
    return servidor;
}

+ (instancetype)noTCPLocalComCorpo:(NSData *)corpo {
    ServidorDeQuadros *servidor = [self new];
    struct sockaddr_in endereco;
    memset(&endereco, 0, sizeof(endereco));
    endereco.sin_family = AF_INET;
    endereco.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    servidor.escuta = socket(AF_INET, SOCK_STREAM, 0);
    bind(servidor.escuta, (struct sockaddr *)&endereco, sizeof(endereco));
    socklen_t tamanho = sizeof(endereco);
    getsockname(servidor.escuta, (struct sockaddr *)&endereco, &tamanho);
    servidor.porta = ntohs(endereco.sin_port);
    [servidor iniciarComCorpo:corpo];
    return servidor;
}

- (void)iniciarComCorpo:(NSData *)corpo {
    self.corpo = corpo;
    self.codigo = 200;
    listen(self.escuta, 8);
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{ [self atender]; });
}

- (void)atender {
    struct pollfd espera = {self.escuta, POLLIN, 0};
    while (YES) {
        if (poll(&espera, 1, 50) > 0) [self responder:accept(self.escuta, NULL, NULL)];
    }
}

- (void)responder:(int)conexao {
    char texto[4096] = {0};
    recv(conexao, texto, sizeof(texto) - 1, 0);
    NSString *pedido = @(texto);
    self.ultimoPedido = [pedido componentsSeparatedByString:@"\r\n"].firstObject;
    self.pedidos += 1;
    if (self.atrasoDaResposta) usleep(self.atrasoDaResposta);
    NSData *corpo = self.corpo;
    NSString *cabecalho = [NSString stringWithFormat:@"HTTP/1.0 %d X\r\nContent-Length: %lu\r\nContent-Type: image/jpeg\r\n\r\n", self.codigo, (unsigned long)corpo.length];
    enviarTudo(conexao, [cabecalho dataUsingEncoding:NSUTF8StringEncoding]);
    enviarTudo(conexao, corpo);
    close(conexao);
}
@end

static void pararProdutor(OBSBridgeContext *ctx) {
    [g_lock lock];
    ctx.running = NO;
    [g_lock unlock];
    if (ctx.timer) dispatch_source_cancel(ctx.timer);
    if (ctx.worker) dispatch_sync(ctx.worker, ^{});
    if (ctx.buscador) dispatch_sync(ctx.buscador, ^{});
    if (ctx.fotografo) dispatch_sync(ctx.fotografo, ^{});
}

static NSDictionary *descreverAmostra(CMSampleBufferRef amostra) {
    CVPixelBufferRef pixels = (CVPixelBufferRef)CMSampleBufferGetImageBuffer(amostra);
    NSDictionary *metadados = (__bridge NSDictionary *)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
    NSString *ultimaPorta = (__bridge NSString *)CMGetAttachment(amostra, CFSTR("LastPortType"), NULL);
    return @{
        @"largura": @(CVPixelBufferGetWidth(pixels)), @"altura": @(CVPixelBufferGetHeight(pixels)),
        @"formato": @(CVPixelBufferGetPixelFormatType(pixels)), @"porta": metadados[@"PortType"] ?: @"",
        @"mestre": metadados[@"SynchronizedStreamsIsMaster"] ?: @"", @"ultimaPorta": ultimaPorta ?: @""
    };
}

static NSDictionary *descricaoEsperadaDaCamera(size_t largura, size_t altura, OSType formato, NSString *porta, NSString *camera) {
    return @{
        @"largura": @(largura), @"altura": @(altura), @"formato": @(formato), @"porta": porta,
        @"mestre": @YES, @"ultimaPorta": camera
    };
}

static NSDictionary *descricaoEsperada(size_t largura, size_t altura, OSType formato, NSString *porta) {
    return descricaoEsperadaDaCamera(largura, altura, formato, porta, @"PortTypeBack");
}

static NSArray<NSNumber *> *lumasDosQuadrantes(CMSampleBufferRef amostra) {
    CVPixelBufferRef pixels = (CVPixelBufferRef)CMSampleBufferGetImageBuffer(amostra);
    CVPixelBufferLockBaseAddress(pixels, kCVPixelBufferLock_ReadOnly);
    const uint8_t *luma = CVPixelBufferGetBaseAddressOfPlane(pixels, 0);
    size_t linha = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0);
    size_t largura = CVPixelBufferGetWidthOfPlane(pixels, 0), altura = CVPixelBufferGetHeightOfPlane(pixels, 0);
    NSMutableArray *lumas = [NSMutableArray new];
    for (int quadrante = 0; quadrante < 4; quadrante++) {
        size_t x = (quadrante % 2 ? 3 : 1) * largura / 4, y = (quadrante / 2 ? 3 : 1) * altura / 4;
        [lumas addObject:@(luma[y * linha + x])];
    }
    CVPixelBufferUnlockBaseAddress(pixels, kCVPixelBufferLock_ReadOnly);
    return lumas;
}

static BOOL lumasConferem(CMSampleBufferRef amostra, NSArray<NSNumber *> *esperadas) {
    NSArray<NSNumber *> *lidas = lumasDosQuadrantes(amostra);
    for (int i = 0; i < 4; i++)
        if (labs(lidas[i].integerValue - esperadas[i].integerValue) > 12) return NO;
    return YES;
}

static NSArray<NSNumber *> *lumasDoVideo(void) {
    return @[@191, @255, @103, @28];
}

static NSArray<NSNumber *> *lumasDaGravacao(void) {
    return @[@180, @235, @105, @40];
}

static BOOL duracaoEhUmSobre(CMSampleBufferRef amostra, int quadrosPorSegundo) {
    CMTime duracao = CMSampleBufferGetDuration(amostra);
    return duracao.value == 1 && duracao.timescale == quadrosPorSegundo;
}

static BOOL temposCrescem(NSArray *amostras) {
    for (NSUInteger i = 1; i < amostras.count; i++) {
        CMTime antes = CMSampleBufferGetPresentationTimeStamp((__bridge CMSampleBufferRef)amostras[i - 1]);
        CMTime depois = CMSampleBufferGetPresentationTimeStamp((__bridge CMSampleBufferRef)amostras[i]);
        if (CMTimeCompare(antes, depois) >= 0) return NO;
    }
    return YES;
}

static id anexoDoBuffer(CVPixelBufferRef pixels, CFStringRef chave) {
    return CFBridgingRelease(CVBufferCopyAttachment(pixels, chave, NULL));
}

static BOOL coresDoBufferConferem(CMSampleBufferRef amostra) {
    CVPixelBufferRef pixels = (CVPixelBufferRef)CMSampleBufferGetImageBuffer(amostra);
    BOOL primarias = [anexoDoBuffer(pixels, kCVImageBufferColorPrimariesKey) isEqual:(__bridge id)kCVImageBufferColorPrimaries_P3_D65];
    BOOL funcao = [anexoDoBuffer(pixels, kCVImageBufferTransferFunctionKey) isEqual:(__bridge id)kCVImageBufferTransferFunction_ITU_R_709_2];
    BOOL matriz = [anexoDoBuffer(pixels, kCVImageBufferYCbCrMatrixKey) isEqual:(__bridge id)kCVImageBufferYCbCrMatrix_ITU_R_601_4];
    BOOL espaco = anexoDoBuffer(pixels, kCVImageBufferCGColorSpaceKey) != nil;
    BOOL alinhado = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0) % 64 == 0 && CVPixelBufferGetIOSurface(pixels) != NULL;
    return primarias && funcao && matriz && espaco && alinhado;
}

static BOOL redeDoProdutorConfere(OBSBridgeContext *ctx) {
    NSURLSessionConfiguration *rede = ctx.networkSession.configuration;
    return rede.timeoutIntervalForRequest == 2 && rede.timeoutIntervalForResource == 2 &&
        rede.requestCachePolicy == NSURLRequestReloadIgnoringLocalCacheData;
}

static BOOL configuracaoDoProdutorConfere(OBSBridgeContext *ctx) {
    NSString *fila = @(dispatch_queue_get_label(ctx.worker));
    CFStringRef espaco = CGColorSpaceCopyName((__bridge CGColorSpaceRef)ctx.colorSpace);
    BOOL displayP3 = espaco && CFEqual(espaco, kCGColorSpaceDisplayP3);
    if (espaco) CFRelease(espaco);
    BOOL filaDaBusca = [@(dispatch_queue_get_label(ctx.buscador)) isEqual:@"com.aquiles.obsgraphbridge.busca"];
    BOOL filaDaFoto = [@(dispatch_queue_get_label(ctx.fotografo)) isEqual:@"com.aquiles.obsgraphbridge.foto"];
    return [fila isEqual:@"com.aquiles.obsgraphbridge.frames"] && filaDaBusca && filaDaFoto && ctx.renderContext != nil && displayP3 && redeDoProdutorConfere(ctx);
}

static int executarEmProcesso(NSString *executavel, NSString *cenario) {
    NSTask *tarefa = [NSTask new];
    tarefa.executableURL = [NSURL fileURLWithPath:executavel];
    tarefa.arguments = @[cenario];
    if (![tarefa launchAndReturnError:NULL]) return 1;
    [tarefa waitUntilExit];
    return tarefa.terminationStatus;
}
