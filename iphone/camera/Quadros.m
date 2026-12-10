#import "Ponte.h"

unsigned long g_emittedVideo;
unsigned long g_emittedStill;
unsigned long g_fetchFailures;
unsigned long g_emittedRecord;
unsigned long g_photoSyntheticCompletions;
void (*g_originalPhysicalEmitSequence)(id, SEL, long long);

typedef struct {
    CGImageRef imagem;
    CIContext *render;
    CGColorSpaceRef espaco;
    CMTime pts;
    int fps;
} OrigemDoQuadro;

typedef struct {
    size_t largura;
    size_t altura;
    NSString *porta;
    BOOL mestre;
    OSType formato;
    int rotacao;
} SaidaDoQuadro;

typedef struct {
    CVPixelBufferRef pixels;
    size_t largura;
    size_t altura;
    CGColorSpaceRef espaco;
} DestinoDoQuadro;

typedef struct {
    BOOL ativo;
    BOOL soPrevia;
    id configuracoesDaFoto;
    id fluxoDaFoto;
} PedidoDoQuadro;

typedef struct {
    NSUInteger largura;
    NSUInteger altura;
    BOOL temFonteDeFoto;
} EstadoDasFontes;

typedef struct {
    CMSampleBufferRef video;
    CMSampleBufferRef gravacao;
    id compressor;
    id entradaDoCompressor;
} AmostrasDoQuadro;

static BOOL VCPFormatSupported(OSType fmt) {
    return fmt == kCVPixelFormatType_32BGRA || fmt == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange ||
           fmt == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange;
}

static BOOL dimensaoSuportada(size_t medida) {
    return medida >= 2 && medida <= 8192;
}

static BOOL dimensoesCombinamComFormato(OSType formato, size_t largura, size_t altura) {
    if (formato == kCVPixelFormatType_32BGRA) return YES;
    return largura % 2 == 0 && altura % 2 == 0;
}

static BOOL destinoSuportado(DestinoDoQuadro destino) {
    if (!destino.pixels || !destino.espaco) return NO;
    OSType formato = CVPixelBufferGetPixelFormatType(destino.pixels);
    if (!VCPFormatSupported(formato)) return NO;
    if (!dimensaoSuportada(destino.largura) || !dimensaoSuportada(destino.altura)) return NO;
    return dimensoesCombinamComFormato(formato, destino.largura, destino.altura);
}

static BOOL rotacaoSuportada(int rotacao) {
    switch (rotacao) {
        case 0: case 90: case 180: case 270: return YES;
        default: return NO;
    }
}

static CGImagePropertyOrientation orientacaoDaRotacao(int rotacao) {
    switch (rotacao) {
        case 90: return kCGImagePropertyOrientationRight;
        case 180: return kCGImagePropertyOrientationDown;
        case 270: return kCGImagePropertyOrientationLeft;
        default: return kCGImagePropertyOrientationUp;
    }
}

static BOOL desenhoPossivel(CGImageRef frame, CIContext *context, DestinoDoQuadro destino, int rotacao) {
    if (!frame || !context) return NO;
    return destinoSuportado(destino) && rotacaoSuportada(rotacao);
}

static CIImage *imagemNaOrigem(CGImageRef frame, int rotacao) {
    CIImage *image = [CIImage imageWithCGImage:frame];
    image = [image imageByApplyingCGOrientation:orientacaoDaRotacao(rotacao)];
    CGRect e = image.extent;
    return [image imageByApplyingTransform:CGAffineTransformMakeTranslation(-e.origin.x, -e.origin.y)];
}

static CIImage *imagemCobrindoDestino(CIImage *image, size_t w, size_t h) {
    CGRect e = image.extent;
    CGFloat scale = MAX(w / e.size.width, h / e.size.height);
    image = [image imageByApplyingTransform:CGAffineTransformMakeScale(scale, scale)];
    e = image.extent;
    return [image imageByApplyingTransform:CGAffineTransformMakeTranslation((w-e.size.width)/2-e.origin.x, (h-e.size.height)/2-e.origin.y)];
}

static void VCPDrawFrame(CGImageRef frame, CIContext *context, DestinoDoQuadro destino, int rotation) {
    if (!desenhoPossivel(frame, context, destino, rotation)) return;
    CIImage *image = imagemCobrindoDestino(imagemNaOrigem(frame, rotation), destino.largura, destino.altura);
    [context render:image toCVPixelBuffer:destino.pixels bounds:CGRectMake(0, 0, destino.largura, destino.altura) colorSpace:destino.espaco];
}

static BOOL tamanhoDeJPEGAceito(NSData *data) {
    return data.length >= 4 && data.length <= 2*1024*1024;
}

static BOOL comecaComoJPEG(NSData *data) {
    const uint8_t *bytes = data.bytes;
    return bytes[0] == 0xff && bytes[1] == 0xd8;
}

static BOOL dimensoesDaImagemAceitas(CGImageRef image) {
    return CGImageGetWidth(image) <= 4096 && CGImageGetHeight(image) <= 4096;
}

static CGImageRef primeiraImagemDoJPEG(NSData *data) {
    CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
    CGImageRef image = source ? CGImageSourceCreateImageAtIndex(source, 0, NULL) : NULL;
    if (source) CFRelease(source);
    return image;
}

static CGImageRef imageFromJPEG(NSData *data) {
    if (!tamanhoDeJPEGAceito(data) || !comecaComoJPEG(data)) return NULL;
    CGImageRef image = primeiraImagemDoJPEG(data);
    if (image && !dimensoesDaImagemAceitas(image)) {
        CGImageRelease(image); return NULL;
    }
    return image;
}

static CGImageRef quadroPelaRede(NSString *address, NSURLSession *session) {
    dispatch_semaphore_t signal = dispatch_semaphore_create(0);
    __block NSData *data = nil;
    __block NSHTTPURLResponse *response = nil;
    NSURLSessionDataTask *task = [session dataTaskWithURL:[NSURL URLWithString:address]
        completionHandler:^(NSData *bytes, NSURLResponse *reply, NSError *error) {
            if (!error) { data = bytes; response = (NSHTTPURLResponse *)reply; }
            dispatch_semaphore_signal(signal);
        }];
    [task resume];
    if (dispatch_semaphore_wait(signal, dispatch_time(DISPATCH_TIME_NOW, 3*NSEC_PER_SEC)) != 0) {
        [task cancel]; return NULL;
    }
    if (response.statusCode != 200) return NULL;
    return imageFromJPEG(data);
}

static CGImageRef copyFrame(NSString *address, NSString *socketPath, NSURLSession *session) {
    if (socketPath.length) {
        NSURL *url = [NSURL URLWithString:address];
        NSData *data = httpGetOverUnix(socketPath, url.path, 2, 2*1024*1024);
        return imageFromJPEG(data);
    }
    return quadroPelaRede(address, session);
}

static NSDictionary *atributosDeCor(CGColorSpaceRef space) {
    return @{
        (id)kCVImageBufferColorPrimariesKey:(id)kCVImageBufferColorPrimaries_P3_D65,
        (id)kCVImageBufferTransferFunctionKey:(id)kCVImageBufferTransferFunction_ITU_R_709_2,
        (id)kCVImageBufferYCbCrMatrixKey:(id)kCVImageBufferYCbCrMatrix_ITU_R_601_4,
        (id)kCVImageBufferCGColorSpaceKey:(__bridge id)space
    };
}

static NSDictionary *atributosDeAlocacao(void) {
    return @{
        (id)kCVPixelBufferIOSurfacePropertiesKey:@{},
        (id)kCVPixelBufferBytesPerRowAlignmentKey:@64,
        (id)kCVPixelBufferPlaneAlignmentKey:@128
    };
}

static CVPixelBufferRef novoBufferDePixels(SaidaDoQuadro saida, CGColorSpaceRef space) {
    NSDictionary *attachments = atributosDeCor(space);
    NSDictionary *allocation = atributosDeAlocacao();
    CVPixelBufferRef pixels = NULL;
    if (CVPixelBufferCreate(NULL, saida.largura, saida.altura, saida.formato,
        (__bridge CFDictionaryRef)allocation, &pixels) != kCVReturnSuccess || !pixels) return NULL;
    CVBufferSetAttachments(pixels, (__bridge CFDictionaryRef)attachments, kCVAttachmentMode_ShouldPropagate);
    return pixels;
}

static void anexarMetadadosDaAmostra(CMSampleBufferRef sample, SaidaDoQuadro saida) {
    CMSetAttachment(sample, CFSTR("MetadataDictionary"),
                    (__bridge CFTypeRef)[@{@"PortType":saida.porta,
                        @"SynchronizedStreamsIsMaster":@(saida.mestre)} mutableCopy],
                    kCMAttachmentMode_ShouldPropagate);
    CMSetAttachment(sample, CFSTR("LastPortType"), CFSTR("PortTypeBack"),
                    kCMAttachmentMode_ShouldPropagate);
}

static CMSampleBufferRef amostraDoBuffer(CVPixelBufferRef pixels, OrigemDoQuadro origem, SaidaDoQuadro saida) {
    CMVideoFormatDescriptionRef format = NULL;
    CMSampleBufferRef sample = NULL;
    if (CMVideoFormatDescriptionCreateForImageBuffer(NULL, pixels, &format) == noErr) {
        CMSampleTimingInfo timing = {CMTimeMake(1, origem.fps), origem.pts, kCMTimeInvalid};
        if (CMSampleBufferCreateReadyWithImageBuffer(NULL, pixels, format, &timing, &sample) == noErr)
            anexarMetadadosDaAmostra(sample, saida);
    }
    if (format) CFRelease(format);
    return sample;
}

static BOOL origemCompleta(OrigemDoQuadro origem) {
    return origem.imagem && origem.render && origem.espaco;
}

static CMSampleBufferRef copySample(OrigemDoQuadro origem, SaidaDoQuadro saida) {
    if (!origemCompleta(origem)) return NULL;
    CVPixelBufferRef pixels = novoBufferDePixels(saida, origem.espaco);
    if (!pixels) return NULL;
    DestinoDoQuadro destino = {pixels, saida.largura, saida.altura, origem.espaco};
    VCPDrawFrame(origem.imagem, origem.render, destino, saida.rotacao);
    CMSampleBufferRef sample = amostraDoBuffer(pixels, origem, saida);
    CVPixelBufferRelease(pixels);
    return sample;
}

static void emitStillSequence(OBSBridgeContext *ctx) {
    static long long sequence;
    if (!g_originalPhysicalEmitSequence || !ctx.stillSource) return;
    id output = ((id (*)(id, SEL, id))objc_msgSend)(ctx.stillSource,
        sel_registerName("outputForPortType:"), @"OBSBridgeStill");
    if (!output) return;
    sequence += 1;
    g_originalPhysicalEmitSequence(output, sel_registerName(
        "emitStillImageReferenceFrameBracketedCaptureSequenceNumberMessageWithSequenceNumber:"), sequence);
}

static BOOL tickDaSequenciaDeFoto(void) {
    static unsigned tick;
    return ++tick % 5 == 1;
}

static PedidoDoQuadro lerPedido(OBSBridgeContext *ctx) {
    [g_lock lock];
    PedidoDoQuadro pedido = {ctx.running && leaseValid(), g_previewOnly, ctx.pendingPhotoSettings, ctx.pendingPhotoStream};
    [g_lock unlock];
    return pedido;
}

static EstadoDasFontes lerFontes(OBSBridgeContext *ctx) {
    [g_lock lock];
    EstadoDasFontes fontes = {ctx.videoWidth, ctx.videoHeight, ctx.stillSource != nil};
    [g_lock unlock];
    if (!fontes.largura) { fontes.largura = 1584; fontes.altura = 1188; }
    return fontes;
}

static BOOL sequenciaDeFotoDevida(PedidoDoQuadro pedido, EstadoDasFontes fontes, BOOL tickDaSequencia) {
    if (pedido.soPrevia || !tickDaSequencia) return NO;
    return fontes.temFonteDeFoto;
}

static BOOL fotoDevida(PedidoDoQuadro pedido, EstadoDasFontes fontes, BOOL tickDaSequencia) {
    if (!fontes.temFonteDeFoto) return NO;
    if (pedido.configuracoesDaFoto) return YES;
    return !pedido.soPrevia && tickDaSequencia;
}

static BOOL compressorPronto(id compressor, id entrada) {
    if (!g_videoInjection) return NO;
    return compressor && entrada;
}

static CMSampleBufferRef amostraDeVideo(OBSBridgeContext *ctx, OrigemDoQuadro origem, EstadoDasFontes fontes) {
    SaidaDoQuadro saida = {fontes.largura, fontes.altura, @"OBSBridgeVideo", ctx.masterSource,
        kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, 270};
    return copySample(origem, saida);
}

static CMSampleBufferRef amostraDeFoto(OBSBridgeContext *ctx, OrigemDoQuadro origem, PedidoDoQuadro pedido) {
    SaidaDoQuadro saida = {4032, 3024, @"OBSBridgeStill", ctx.masterSource,
        kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, 270};
    CMSampleBufferRef still = copySample(origem, saida);
    if (still && pedido.configuracoesDaFoto)
        CMSetAttachment(still, CFSTR("BWStillImageCaptureSettings"),
            (__bridge CFTypeRef)pedido.configuracoesDaFoto, kCMAttachmentMode_ShouldPropagate);
    return still;
}

static CMSampleBufferRef amostraDeGravacao(OBSBridgeContext *ctx, OrigemDoQuadro origem, AmostrasDoQuadro amostras) {
    if (!ctx.recordSource && !compressorPronto(amostras.compressor, amostras.entradaDoCompressor)) return NULL;
    SaidaDoQuadro saida = {1920, 1080, ctx.recordSource ? @"OBSBridgeRecord" : @"Back", YES,
        kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, 270};
    return copySample(origem, saida);
}

static OrigemDoQuadro origemDoQuadro(OBSBridgeContext *ctx, CGImageRef image) {
    CGColorSpaceRef space = (__bridge CGColorSpaceRef)ctx.colorSpace;
    CMTime pts = CMClockGetTime(CMClockGetHostTimeClock());
    return (OrigemDoQuadro){image, ctx.renderContext, space, pts, ctx.frameRate};
}

static AmostrasDoQuadro fabricarAmostras(OBSBridgeContext *ctx, CGImageRef image, EstadoDasFontes fontes) {
    OrigemDoQuadro origem = origemDoQuadro(ctx, image);
    AmostrasDoQuadro amostras = {NULL, NULL, nil, nil};
    amostras.video = amostraDeVideo(ctx, origem, fontes);
    amostras.compressor = ctx.recordCompressor;
    amostras.entradaDoCompressor = ctx.recordInput;
    amostras.gravacao = amostraDeGravacao(ctx, origem, amostras);
    return amostras;
}

static void entregarAmostra(id fonte, CMSampleBufferRef amostra) {
    ((void (*)(id, SEL, CMSampleBufferRef))objc_msgSend)(fonte, sel_registerName("processBuffer:"), amostra);
}

static void emitirVideo(OBSBridgeContext *ctx, CMSampleBufferRef video) {
    entregarAmostra(ctx.videoSource, video);
    __atomic_add_fetch(&g_emittedVideo, 1, __ATOMIC_RELAXED);
}

static void concluirFotoPedida(id fluxo) {
    id delegate = getObject(fluxo, "stillImageCaptureDelegate");
    if (!hasABI(object_getClass(delegate), "captureStreamDidCompleteStillImageCapture:", "v24@0:8@16")) return;
    ((void (*)(id, SEL, id))objc_msgSend)(delegate,
        sel_registerName("captureStreamDidCompleteStillImageCapture:"), fluxo);
    __atomic_add_fetch(&g_photoSyntheticCompletions, 1, __ATOMIC_RELAXED);
}

static void encerrarPedidoDaFoto(OBSBridgeContext *ctx, PedidoDoQuadro pedido) {
    [g_lock lock];
    if (ctx.pendingPhotoSettings == pedido.configuracoesDaFoto) {
        ctx.pendingPhotoSettings = nil;
        ctx.pendingPhotoStream = nil;
    }
    [g_lock unlock];
    id fluxo = pedido.fluxoDaFoto;
    if (fluxo)
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_MSEC * 100),
            g_controlQueue, ^{ concluirFotoPedida(fluxo); });
}

static void emitirFoto(OBSBridgeContext *ctx, CMSampleBufferRef still, PedidoDoQuadro pedido) {
    entregarAmostra(ctx.stillSource, still);
    __atomic_add_fetch(&g_emittedStill, 1, __ATOMIC_RELAXED);
    if (pedido.configuracoesDaFoto) encerrarPedidoDaFoto(ctx, pedido);
}

static void emitirGravacao(OBSBridgeContext *ctx, AmostrasDoQuadro amostras) {
    if (ctx.recordSource)
        entregarAmostra(ctx.recordSource, amostras.gravacao);
    else if (compressorPronto(amostras.compressor, amostras.entradaDoCompressor))
        ((void (*)(id, SEL, CMSampleBufferRef, id))objc_msgSend)(amostras.compressor,
            sel_registerName("renderSampleBuffer:forInput:"), amostras.gravacao, amostras.entradaDoCompressor);
    __atomic_add_fetch(&g_emittedRecord, 1, __ATOMIC_RELAXED);
}

static void emitirAmostras(OBSBridgeContext *ctx, AmostrasDoQuadro amostras) {
    if (amostras.video) emitirVideo(ctx, amostras.video);
    if (amostras.gravacao) emitirGravacao(ctx, amostras);
}

static void liberarAmostras(AmostrasDoQuadro amostras) {
    if (amostras.video) CFRelease(amostras.video);
    if (amostras.gravacao) CFRelease(amostras.gravacao);
}

static BOOL concessaoAtiva(OBSBridgeContext *ctx) {
    [g_lock lock];
    BOOL ativa = ctx.running && leaseValid();
    [g_lock unlock];
    return ativa;
}

static void pedirBusca(OBSBridgeContext *ctx) {
    [g_lock lock];
    BOOL ocupado = ctx.buscaEmCurso;
    ctx.buscaEmCurso = YES;
    [g_lock unlock];
    if (ocupado) return;
    dispatch_async(ctx.buscador, ^{
        @autoreleasepool {
            CGImageRef image = copyFrame(ctx.url, ctx.socket, ctx.networkSession);
            if (!image) __atomic_add_fetch(&g_fetchFailures, 1, __ATOMIC_RELAXED);
            [g_lock lock];
            ctx.ultimoQuadro = image ? CFBridgingRelease(image) : nil;
            ctx.buscaEmCurso = NO;
            [g_lock unlock];
        }
    });
}

static BOOL reservarFotografo(OBSBridgeContext *ctx, id configuracoesDaFoto) {
    [g_lock lock];
    BOOL fotoJaAtendida = configuracoesDaFoto && ctx.pendingPhotoSettings != configuracoesDaFoto;
    BOOL reservado = !ctx.fotoEmCurso && !fotoJaAtendida;
    if (reservado) ctx.fotoEmCurso = YES;
    [g_lock unlock];
    return reservado;
}

static void liberarFotografo(OBSBridgeContext *ctx) {
    [g_lock lock];
    ctx.fotoEmCurso = NO;
    [g_lock unlock];
}

static void pedirFoto(OBSBridgeContext *ctx, CGImageRef image, PedidoDoQuadro pedido) {
    if (!reservarFotografo(ctx, pedido.configuracoesDaFoto)) return;
    if (pedido.configuracoesDaFoto) emitStillSequence(ctx);
    OrigemDoQuadro origem = origemDoQuadro(ctx, image);
    CGImageRetain(image);
    dispatch_async(ctx.fotografo, ^{
        @autoreleasepool {
            CMSampleBufferRef foto = amostraDeFoto(ctx, origem, pedido);
            CGImageRelease(origem.imagem);
            if (foto && concessaoAtiva(ctx)) emitirFoto(ctx, foto, pedido);
            if (foto) CFRelease(foto);
            liberarFotografo(ctx);
        }
    });
}

static CGImageRef copiarUltimoQuadro(OBSBridgeContext *ctx) {
    [g_lock lock];
    id quadro = ctx.ultimoQuadro;
    CGImageRef image = quadro ? CGImageRetain((__bridge CGImageRef)quadro) : NULL;
    [g_lock unlock];
    return image;
}

static void produce(OBSBridgeContext *ctx) {
    @autoreleasepool {
        PedidoDoQuadro pedido = lerPedido(ctx);
        if (!pedido.ativo || !ctx.masterSource) return;
        pedirBusca(ctx);
        CGImageRef image = copiarUltimoQuadro(ctx);
        if (!image) return;
        BOOL tickDaSequencia = tickDaSequenciaDeFoto();
        EstadoDasFontes fontes = lerFontes(ctx);
        if (sequenciaDeFotoDevida(pedido, fontes, tickDaSequencia)) emitStillSequence(ctx);
        AmostrasDoQuadro amostras = fabricarAmostras(ctx, image, fontes);
        if (concessaoAtiva(ctx)) emitirAmostras(ctx, amostras);
        liberarAmostras(amostras);
        if (fotoDevida(pedido, fontes, tickDaSequencia)) pedirFoto(ctx, image, pedido);
        CGImageRelease(image);
    }
}

static BOOL produtorPronto(OBSBridgeContext *ctx) {
    BOOL cameraGraph = [getObject(ctx.graph, "applicationID") isEqual:kCameraApp];
    if (!ctx.videoConnected) return NO;
    if (!cameraGraph) return YES;
    return ctx.stillConnected && ctx.metadataConnected;
}

static BOOL partidaPermitida(OBSBridgeContext *ctx) {
    BOOL pronto = produtorPronto(ctx);
    if (ctx.running) return NO;
    return leaseValid() && pronto;
}

static void prepararRede(OBSBridgeContext *ctx) {
    NSURLSessionConfiguration *network = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    network.timeoutIntervalForRequest = 2;
    network.timeoutIntervalForResource = 2;
    network.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
    ctx.networkSession = [NSURLSession sessionWithConfiguration:network];
}

static void prepararRenderizacao(OBSBridgeContext *ctx) {
    ctx.renderContext = [CIContext contextWithOptions:@{}];
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceDisplayP3);
    ctx.colorSpace = (__bridge_transfer id)space;
}

static void iniciarRelogio(OBSBridgeContext *ctx) {
    ctx.timer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, ctx.worker);
    dispatch_source_set_timer(ctx.timer, DISPATCH_TIME_NOW, NSEC_PER_SEC/ctx.frameRate, NSEC_PER_MSEC);
    dispatch_source_set_event_handler(ctx.timer, ^{ produce(ctx); });
    dispatch_resume(ctx.timer);
}

void startProducer(OBSBridgeContext *ctx) {
    [g_lock lock];
    if (!partidaPermitida(ctx)) {
        [g_lock unlock]; return;
    }
    ctx.running = YES;
    ctx.url = g_url;
    ctx.socket = g_socket;
    ctx.frameRate = g_frameRate;
    prepararRede(ctx);
    ctx.worker = dispatch_queue_create("com.aquiles.obsgraphbridge.frames", DISPATCH_QUEUE_SERIAL);
    ctx.buscador = dispatch_queue_create("com.aquiles.obsgraphbridge.busca", DISPATCH_QUEUE_SERIAL);
    ctx.fotografo = dispatch_queue_create("com.aquiles.obsgraphbridge.foto", DISPATCH_QUEUE_SERIAL);
    ctx.buscaEmCurso = NO;
    ctx.fotoEmCurso = NO;
    ctx.ultimoQuadro = nil;
    prepararRenderizacao(ctx);
    iniciarRelogio(ctx);
    [g_lock unlock];
}
