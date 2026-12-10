#import <Foundation/Foundation.h>
#include "Dispositivo.m"

NSRecursiveLock *g_lock;

static int falhas = 0;

static void conferir(NSString *nome, BOOL condicao) {
    printf("%s %s\n", condicao ? "ok" : "FALHOU", nome.UTF8String);
    if (!condicao) falhas++;
}

static id g_dispositivoRecebido;
static float g_torchRecebido, g_maxTorchRecebido, g_viesRecebido, g_lenteRecebida;
static BOOL g_autoTorchRecebido, g_autoFlashRecebido;
static int g_flashRecebido[4];
static int g_viesRequestID, g_lenteRequestID;
static CGRect g_retanguloRecebido;
static id *g_erroRecebido;

static void falsoTorch(id d, SEL s, float v) { g_dispositivoRecebido = d; g_torchRecebido = v; }
static void falsoMaxTorch(id d, SEL s, float v) { g_maxTorchRecebido = v; }
static void falsoAutoTorch(id d, SEL s, BOOL v) { g_autoTorchRecebido = v; }
static void falsoFlashMode(id d, SEL s, int a, int b, int c, int e) {
    g_flashRecebido[0] = a; g_flashRecebido[1] = b; g_flashRecebido[2] = c; g_flashRecebido[3] = e;
}
static BOOL falsoAutoFlash(id d, SEL s, BOOL v, id *erro) { g_autoFlashRecebido = v; g_erroRecebido = erro; return YES; }
static void falsoBias(id d, SEL s, float v, int req) { g_viesRecebido = v; g_viesRequestID = req; }
static void falsoFocoManual(id d, SEL s, float v, int req) { g_lenteRecebida = v; g_lenteRequestID = req; }
static void falsoRetangulo(id d, SEL s, CGRect r) { g_retanguloRecebido = r; }

static unsigned long contagem(NSString *chave) {
    return [g_pedidosDoAparelho[[chave stringByAppendingString:@"Count"]] unsignedLongValue];
}

static void chamaOOriginalEAnotaOValor(void) {
    id dispositivo = [NSObject new];
    g_originalSetTorchLevel = falsoTorch;
    bridgeSetTorchLevel(dispositivo, @selector(setTorchLevel:), 1.0f);
    conferir(@"dispositivo: a lanterna chama o original com o mesmo nível", g_dispositivoRecebido == dispositivo && g_torchRecebido == 1.0f);
    conferir(@"dispositivo: a lanterna anota o nível pedido", [g_pedidosDoAparelho[@"torchLevel"] floatValue] == 1.0f);

    g_originalSetMaxTorchLevel = falsoMaxTorch;
    bridgeSetMaxTorchLevel(dispositivo, @selector(setMaxTorchLevel:), 0.5f);
    conferir(@"dispositivo: o teto da lanterna passa pelo original e é anotado", g_maxTorchRecebido == 0.5f && [g_pedidosDoAparelho[@"maxTorchLevel"] floatValue] == 0.5f);

    g_originalSetAutoTorch = falsoAutoTorch;
    bridgeSetAutoTorch(dispositivo, @selector(setAutomaticallyAdjustsTorch:), YES);
    conferir(@"dispositivo: a lanterna automática passa e é anotada", g_autoTorchRecebido == YES && [g_pedidosDoAparelho[@"automaticallyAdjustsTorch"] boolValue] == YES);
}

static void anotaOFlashEAExposicao(void) {
    id dispositivo = [NSObject new];
    g_originalSetFlashMode = falsoFlashMode;
    bridgeSetFlashMode(dispositivo, @selector(setStillImageSceneMonitoringFlashMode:hdrMode:qualityPrioritization:digitalFlashMode:), 2, 0, 1, 0);
    NSDictionary *flash = g_pedidosDoAparelho[@"flashMode"];
    BOOL flashOk = g_flashRecebido[0] == 2 && g_flashRecebido[2] == 1;
    conferir(@"dispositivo: o modo de flash passa os quatro inteiros e anota flashMode e qualidade",
        flashOk && [flash[@"flashMode"] intValue] == 2 && [flash[@"qualityPrioritization"] intValue] == 1);

    int erroLocal = 0;
    g_originalSetAutoFlash = falsoAutoFlash;
    BOOL resultado = bridgeSetAutoFlash(dispositivo, @selector(setAutoFlashEnabled:error:), YES, (id *)&erroLocal);
    conferir(@"dispositivo: o flash automático devolve o resultado do original, anota e repassa o ponteiro de erro",
        resultado == YES && g_autoFlashRecebido == YES && g_erroRecebido == (id *)&erroLocal && [g_pedidosDoAparelho[@"autoFlashEnabled"] boolValue] == YES);

    g_originalSetExposureBias = falsoBias;
    bridgeSetExposureBias(dispositivo, @selector(setExposureTargetBias:requestID:), 0.25f, 7);
    conferir(@"dispositivo: o viés de exposição passa valor e requestID e anota o viés",
        g_viesRecebido == 0.25f && g_viesRequestID == 7 && [g_pedidosDoAparelho[@"exposureTargetBias"] floatValue] == 0.25f);
}

static void anotaOFocoEORetangulo(void) {
    id dispositivo = [NSObject new];
    g_originalSetFocusManual = falsoFocoManual;
    bridgeSetFocusManual(dispositivo, @selector(setFocusModeManualWithLensPosition:requestID:), 0.8f, 3);
    conferir(@"dispositivo: o foco manual passa lente e requestID e anota a posição da lente",
        g_lenteRecebida == 0.8f && g_lenteRequestID == 3 && [g_pedidosDoAparelho[@"focusLensPosition"] floatValue] == 0.8f);

    g_originalSetExposureRect = falsoRetangulo;
    CGRect pedido = CGRectMake(0.35, 0.47, 0.19, 0.25);
    bridgeSetExposureRect(dispositivo, @selector(setExposureModeAutoWithRect:), pedido);
    NSDictionary *retangulo = g_pedidosDoAparelho[@"exposureRect"];
    conferir(@"dispositivo: a exposição por área passa o retângulo pelo original",
        CGRectEqualToRect(g_retanguloRecebido, pedido));
    conferir(@"dispositivo: a exposição por área anota x, y, largura e altura",
        [retangulo[@"x"] doubleValue] == 0.35 && [retangulo[@"y"] doubleValue] == 0.47 &&
        [retangulo[@"largura"] doubleValue] == 0.19 && [retangulo[@"altura"] doubleValue] == 0.25);
}

static void contaCadaPedidoEAvancaOSequencial(void) {
    unsigned long sequencialAntes = g_pedidosDoAparelhoSeq;
    id dispositivo = [NSObject new];
    g_originalSetTorchLevel = falsoTorch;
    bridgeSetTorchLevel(dispositivo, @selector(setTorchLevel:), 0.0f);
    bridgeSetTorchLevel(dispositivo, @selector(setTorchLevel:), 1.0f);
    conferir(@"dispositivo: cada pedido de lanterna soma uma à contagem", contagem(@"torchLevel") == 2);
    conferir(@"dispositivo: o último valor anotado é o do pedido mais recente", [g_pedidosDoAparelho[@"torchLevel"] floatValue] == 1.0f);
    conferir(@"dispositivo: o sequencial de pedidos avança a cada anotação", g_pedidosDoAparelhoSeq == sequencialAntes + 2);
}

static void oEstadoRelataOsGanchosProntosEOsPedidos(void) {
    g_originalSetTorchLevel = falsoTorch;
    g_originalSetExposureRect = NULL;
    NSDictionary *estado = estadoDosPedidosDoAparelho();
    conferir(@"estado: relata o gancho da lanterna como pronto quando o original foi guardado", [estado[@"torchHookReady"] boolValue] == YES);
    conferir(@"estado: relata o gancho da área de exposição como ausente quando o original é nulo", [estado[@"exposureRectHookReady"] boolValue] == NO);
    conferir(@"estado: expõe os pedidos anotados e o sequencial para o Mac ler", estado[@"deviceRequests"] != nil && estado[@"deviceRequestsSeq"] != nil);
}

int main(void) {
    @autoreleasepool {
        g_lock = [NSRecursiveLock new];
        g_pedidosDoAparelho = [NSMutableDictionary new];
        chamaOOriginalEAnotaOValor();
        anotaOFlashEAExposicao();
        anotaOFocoEORetangulo();
        contaCadaPedidoEAvancaOSequencial();
        oEstadoRelataOsGanchosProntosEOsPedidos();
    }
    printf(falhas ? "DISPOSITIVO: %d FALHAS\n" : "DISPOSITIVO: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
