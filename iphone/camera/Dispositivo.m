#import "Ponte.h"

NSMutableDictionary *g_pedidosDoAparelho;
unsigned long g_pedidosDoAparelhoSeq;
void (*g_originalSetTorchLevel)(id, SEL, float);
void (*g_originalSetMaxTorchLevel)(id, SEL, float);
void (*g_originalSetAutoTorch)(id, SEL, BOOL);
void (*g_originalSetFlashMode)(id, SEL, int, int, int, int);
BOOL (*g_originalSetAutoFlash)(id, SEL, BOOL, id *);
void (*g_originalSetExposureBias)(id, SEL, float, int);
void (*g_originalSetFocusManual)(id, SEL, float, int);
void (*g_originalSetExposureRect)(id, SEL, CGRect);

static void anotarPedidoDoAparelho(NSString *chave, id valor) {
    [g_lock lock];
    NSString *contagem = [chave stringByAppendingString:@"Count"];
    g_pedidosDoAparelho[contagem] = @([g_pedidosDoAparelho[contagem] unsignedLongValue] + 1);
    g_pedidosDoAparelho[chave] = valor ?: [NSNull null];
    g_pedidosDoAparelhoSeq++;
    [g_lock unlock];
}

static NSDictionary *pedidoDeRetangulo(CGRect retangulo) {
    return @{@"x":@(retangulo.origin.x), @"y":@(retangulo.origin.y),
             @"largura":@(retangulo.size.width), @"altura":@(retangulo.size.height)};
}

void bridgeSetTorchLevel(id device, SEL selector, float nivel) {
    g_originalSetTorchLevel(device, selector, nivel);
    anotarPedidoDoAparelho(@"torchLevel", @(nivel));
}

void bridgeSetMaxTorchLevel(id device, SEL selector, float nivel) {
    g_originalSetMaxTorchLevel(device, selector, nivel);
    anotarPedidoDoAparelho(@"maxTorchLevel", @(nivel));
}

void bridgeSetAutoTorch(id device, SEL selector, BOOL automatico) {
    g_originalSetAutoTorch(device, selector, automatico);
    anotarPedidoDoAparelho(@"automaticallyAdjustsTorch", @(automatico));
}

void bridgeSetFlashMode(id device, SEL selector, int flashMode, int hdrMode, int qualidade, int digital) {
    g_originalSetFlashMode(device, selector, flashMode, hdrMode, qualidade, digital);
    anotarPedidoDoAparelho(@"flashMode", @{@"flashMode":@(flashMode), @"hdrMode":@(hdrMode),
        @"qualityPrioritization":@(qualidade), @"digitalFlashMode":@(digital)});
}

BOOL bridgeSetAutoFlash(id device, SEL selector, BOOL habilitado, id *erro) {
    BOOL resultado = g_originalSetAutoFlash(device, selector, habilitado, erro);
    anotarPedidoDoAparelho(@"autoFlashEnabled", @(habilitado));
    return resultado;
}

void bridgeSetExposureBias(id device, SEL selector, float vies, int requestID) {
    g_originalSetExposureBias(device, selector, vies, requestID);
    anotarPedidoDoAparelho(@"exposureTargetBias", @(vies));
}

void bridgeSetFocusManual(id device, SEL selector, float posicaoDaLente, int requestID) {
    g_originalSetFocusManual(device, selector, posicaoDaLente, requestID);
    anotarPedidoDoAparelho(@"focusLensPosition", @(posicaoDaLente));
}

void bridgeSetExposureRect(id device, SEL selector, CGRect retangulo) {
    g_originalSetExposureRect(device, selector, retangulo);
    anotarPedidoDoAparelho(@"exposureRect", pedidoDeRetangulo(retangulo));
}

NSDictionary *estadoDosPedidosDoAparelho(void) {
    return @{
        @"deviceRequests":[g_pedidosDoAparelho copy] ?: @{},
        @"deviceRequestsSeq":@(g_pedidosDoAparelhoSeq),
        @"torchHookReady":@(g_originalSetTorchLevel != NULL),
        @"maxTorchHookReady":@(g_originalSetMaxTorchLevel != NULL),
        @"autoTorchHookReady":@(g_originalSetAutoTorch != NULL),
        @"flashModeHookReady":@(g_originalSetFlashMode != NULL),
        @"autoFlashHookReady":@(g_originalSetAutoFlash != NULL),
        @"exposureBiasHookReady":@(g_originalSetExposureBias != NULL),
        @"focusManualHookReady":@(g_originalSetFocusManual != NULL),
        @"exposureRectHookReady":@(g_originalSetExposureRect != NULL)
    };
}
