#import "Ponte.h"

unsigned long g_fetchFailures;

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

void pedirBusca(OBSBridgeContext *ctx) {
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

CGImageRef copiarUltimoQuadro(OBSBridgeContext *ctx) {
    [g_lock lock];
    id quadro = ctx.ultimoQuadro;
    CGImageRef image = quadro ? CGImageRetain((__bridge CGImageRef)quadro) : NULL;
    [g_lock unlock];
    return image;
}
