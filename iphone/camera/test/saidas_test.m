#import "Ponte.h"

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

static int falhas = 0;

static void conferir(NSString *nome, BOOL obtido, BOOL esperado) {
    BOOL ok = obtido == esperado;
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (!ok) falhas++;
}

@interface NoDeTeste : NSObject
@property (nonatomic, strong) id graph;
@property (nonatomic, strong) id liveFormat;
@end

@implementation NoDeTeste
@end

static NSString *const formatoDaGravacao = @"1920 x 1080 420v";

static NSUInteger chamadasDoOriginal;
static id noRecebido;
static id entradaRecebida;
static CMSampleBufferRef amostraRecebida;
static id portaVistaNaChamada;
static NSException *excecaoDoOriginal;

static NSDictionary *metadadosDaAmostra(CMSampleBufferRef amostra) {
    if (!amostra) return nil;
    NSDictionary *metadados = (__bridge NSDictionary *)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
    return [metadados isKindOfClass:[NSDictionary class]] ? metadados : nil;
}

static void originalDeTeste(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    chamadasDoOriginal++;
    noRecebido = no;
    entradaRecebida = entrada;
    amostraRecebida = amostra;
    portaVistaNaChamada = metadadosDaAmostra(amostra)[@"PortType"];
    if (excecaoDoOriginal) @throw excecaoDoOriginal;
}

static NSValue *chaveDoGrafo(id grafo) {
    return [NSValue valueWithPointer:(__bridge const void *)grafo];
}

static void concessao(BOOL ativa) {
    g_enabled = ativa;
    g_faulted = NO;
    g_continuous = NO;
    g_expires = ativa ? [[NSDate date] timeIntervalSince1970] + 60 : 0;
}

static void recomecar(void) {
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_redirectedGraphs = [NSMutableSet new];
    g_videoInjection = YES;
    g_remoteQueuePortType = @"PortTypeFront";
    g_lastCommitError = nil;
    g_compressorImageSamples = 0;
    g_compressorControlSamples = 0;
    g_remoteQueueRenders = 0;
    g_remoteQueuePortRemaps = 0;
    g_remoteQueueRenderFailures = 0;
    g_forgottenGraphRenders = 0;
    g_grafosEsquecidos = nil;
    g_originalCompressorRender = originalDeTeste;
    g_originalQueueSinkRender = originalDeTeste;
    chamadasDoOriginal = 0;
    noRecebido = nil;
    entradaRecebida = nil;
    amostraRecebida = NULL;
    portaVistaNaChamada = nil;
    excecaoDoOriginal = nil;
    concessao(YES);
}

static CMSampleBufferRef amostraDeImagem(id metadados) {
    CVPixelBufferRef pixels = NULL;
    CVPixelBufferCreate(NULL, 2, 2, kCVPixelFormatType_32BGRA, NULL, &pixels);
    CMVideoFormatDescriptionRef formato = NULL;
    CMVideoFormatDescriptionCreateForImageBuffer(NULL, pixels, &formato);
    CMSampleTimingInfo tempo = {kCMTimeInvalid, kCMTimeZero, kCMTimeInvalid};
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreateReadyWithImageBuffer(NULL, pixels, formato, &tempo, &amostra);
    if (metadados)
        CMSetAttachment(amostra, CFSTR("MetadataDictionary"), (__bridge CFTypeRef)metadados, kCMAttachmentMode_ShouldPropagate);
    CFRelease(formato);
    CVPixelBufferRelease(pixels);
    return amostra;
}

static CMSampleBufferRef amostraDeControle(id metadados) {
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreate(NULL, NULL, true, NULL, NULL, NULL, 0, 0, NULL, 0, NULL, &amostra);
    if (metadados)
        CMSetAttachment(amostra, CFSTR("MetadataDictionary"), (__bridge CFTypeRef)metadados, kCMAttachmentMode_ShouldPropagate);
    return amostra;
}

static NSString *portaDaAmostra(CMSampleBufferRef amostra) {
    return metadadosDaAmostra(amostra)[@"PortType"];
}

static OBSBridgeContext *contextoDoGrafo(id grafo, BOOL mestre) {
    OBSBridgeContext *contexto = [OBSBridgeContext new];
    contexto.graph = grafo;
    contexto.masterSource = mestre;
    g_contexts[chaveDoGrafo(grafo)] = contexto;
    return contexto;
}

static void redirecionar(id grafo) {
    [g_redirectedGraphs addObject:chaveDoGrafo(grafo)];
}

static NoDeTeste *noDoGrafo(id grafo) {
    NoDeTeste *no = [NoDeTeste new];
    no.graph = grafo;
    return no;
}

static NoDeTeste *entradaComFormato(NSString *formato) {
    NoDeTeste *entrada = [NoDeTeste new];
    entrada.liveFormat = formato;
    return entrada;
}

static void rodarCompressor(id no, id entrada, CMSampleBufferRef amostra) {
    bridgeCompressorRender(no, NULL, amostra, entrada);
}

static void rodarFila(id no, id entrada, CMSampleBufferRef amostra) {
    bridgeQueueSinkRender(no, NULL, amostra, entrada);
}

static BOOL guardouAGravacao(OBSBridgeContext *contexto, id no, id entrada) {
    return contexto.recordCompressor == no && contexto.recordInput == entrada;
}

static void compressorConta(void) {
    recomecar();
    CMSampleBufferRef imagem = amostraDeImagem(nil);
    CMSampleBufferRef controle = amostraDeControle(nil);
    id grafo = [NSObject new];
    rodarCompressor(noDoGrafo(grafo), nil, imagem);
    conferir(@"compressor: amostra com imagem conta como imagem", g_compressorImageSamples == 1 && g_compressorControlSamples == 0, YES);
    rodarCompressor(noDoGrafo(grafo), nil, controle);
    conferir(@"compressor: amostra sem imagem conta como controle", g_compressorImageSamples == 1 && g_compressorControlSamples == 1, YES);
    rodarCompressor(noDoGrafo(grafo), nil, NULL);
    conferir(@"compressor: amostra nula conta como controle", g_compressorImageSamples == 1 && g_compressorControlSamples == 2, YES);
    conferir(@"compressor: sempre chama o original", chamadasDoOriginal == 3, YES);
    CFRelease(imagem);
    CFRelease(controle);
}

static void compressorRepassa(void) {
    recomecar();
    CMSampleBufferRef amostra = amostraDeImagem(nil);
    NoDeTeste *no = noDoGrafo([NSObject new]);
    NoDeTeste *entrada = entradaComFormato(formatoDaGravacao);
    rodarCompressor(no, entrada, amostra);
    conferir(@"compressor: repassa nó, amostra e entrada ao original", chamadasDoOriginal == 1 && noRecebido == no && entradaRecebida == entrada && amostraRecebida == amostra, YES);
    CFRelease(amostra);
}

static void compressorGuardaAGravacao(void) {
    recomecar();
    CMSampleBufferRef amostra = amostraDeImagem(nil);
    id grafo = [NSObject new];
    OBSBridgeContext *outro = contextoDoGrafo([NSObject new], YES);
    OBSBridgeContext *contexto = contextoDoGrafo(grafo, YES);
    redirecionar(grafo);
    NoDeTeste *no = noDoGrafo(grafo);
    NoDeTeste *entrada = entradaComFormato(formatoDaGravacao);
    rodarCompressor(no, entrada, amostra);
    conferir(@"compressor: guarda nó e entrada no contexto mestre do grafo redirecionado", guardouAGravacao(contexto, no, entrada), YES);
    conferir(@"compressor: não mexe no contexto de outro grafo", outro.recordCompressor == nil && outro.recordInput == nil, YES);
    NoDeTeste *outraEntrada = entradaComFormato(@"formato 1920 x 1080 com 420v no meio");
    rodarCompressor(no, outraEntrada, amostra);
    conferir(@"compressor: aceita o formato com o texto no meio", guardouAGravacao(contexto, no, outraEntrada), YES);
    CFRelease(amostra);
}

static void compressorNaoGuarda(NSString *nome, void (^preparar)(OBSBridgeContext *contexto), NSString *formato) {
    recomecar();
    CMSampleBufferRef amostra = amostraDeImagem(nil);
    id grafo = [NSObject new];
    OBSBridgeContext *contexto = contextoDoGrafo(grafo, YES);
    redirecionar(grafo);
    preparar(contexto);
    rodarCompressor(noDoGrafo(grafo), entradaComFormato(formato), amostra);
    conferir(nome, contexto.recordCompressor == nil && contexto.recordInput == nil && chamadasDoOriginal == 1, YES);
    CFRelease(amostra);
}

static void compressorNaoGuardaFora(void) {
    compressorNaoGuarda(@"compressor: sem injeção de vídeo não guarda", ^(OBSBridgeContext *contexto) { g_videoInjection = NO; }, formatoDaGravacao);
    compressorNaoGuarda(@"compressor: formato 1280 x 720 não guarda", ^(OBSBridgeContext *contexto) {}, @"1280 x 720 420v");
    compressorNaoGuarda(@"compressor: formato sem 420v não guarda", ^(OBSBridgeContext *contexto) {}, @"1920 x 1080 420f");
    compressorNaoGuarda(@"compressor: formato vazio não guarda", ^(OBSBridgeContext *contexto) {}, @"");
    compressorNaoGuarda(@"compressor: entrada sem formato não guarda", ^(OBSBridgeContext *contexto) {}, nil);
    compressorNaoGuarda(@"compressor: concessão vencida não guarda", ^(OBSBridgeContext *contexto) { concessao(NO); }, formatoDaGravacao);
    compressorNaoGuarda(@"compressor: grafo não redirecionado não guarda", ^(OBSBridgeContext *contexto) { [g_redirectedGraphs removeAllObjects]; }, formatoDaGravacao);
    compressorNaoGuarda(@"compressor: contexto que não é mestre não guarda", ^(OBSBridgeContext *contexto) { contexto.masterSource = NO; }, formatoDaGravacao);
    compressorNaoGuarda(@"compressor: contexto de outro grafo não guarda", ^(OBSBridgeContext *contexto) { contexto.graph = [NSObject new]; }, formatoDaGravacao);
}

static void compressorSemEntrada(void) {
    recomecar();
    CMSampleBufferRef amostra = amostraDeImagem(nil);
    id grafo = [NSObject new];
    OBSBridgeContext *contexto = contextoDoGrafo(grafo, YES);
    redirecionar(grafo);
    rodarCompressor(noDoGrafo(grafo), nil, amostra);
    conferir(@"compressor: sem entrada não guarda e ainda chama o original", contexto.recordCompressor == nil && chamadasDoOriginal == 1, YES);
    CFRelease(amostra);
}

static void filaSemOriginal(void) {
    recomecar();
    g_originalQueueSinkRender = NULL;
    CMSampleBufferRef amostra = amostraDeImagem(@{@"PortType": @"OBSBridgeBack"});
    id grafo = [NSObject new];
    redirecionar(grafo);
    rodarFila(noDoGrafo(grafo), nil, amostra);
    conferir(@"fila: sem o original não conta, não troca e não chama nada", g_remoteQueueRenders == 0 && g_remoteQueuePortRemaps == 0 && chamadasDoOriginal == 0 && [portaDaAmostra(amostra) isEqual:@"OBSBridgeBack"], YES);
    CFRelease(amostra);
}

static void filaTrocaAPorta(void) {
    recomecar();
    CMSampleBufferRef amostra = amostraDeImagem(@{@"PortType": @"OBSBridgeBack", @"Outro": @7});
    id grafo = [NSObject new];
    redirecionar(grafo);
    NoDeTeste *no = noDoGrafo(grafo);
    id entrada = [NSObject new];
    rodarFila(no, entrada, amostra);
    conferir(@"fila: troca a porta OBSBridge pela porta da fila antes do original", [portaVistaNaChamada isEqual:@"PortTypeFront"] && [portaDaAmostra(amostra) isEqual:@"PortTypeFront"], YES);
    conferir(@"fila: conta o render e a troca", g_remoteQueueRenders == 1 && g_remoteQueuePortRemaps == 1 && g_remoteQueueRenderFailures == 0, YES);
    conferir(@"fila: repassa nó, amostra e entrada ao original", chamadasDoOriginal == 1 && noRecebido == no && entradaRecebida == entrada && amostraRecebida == amostra, YES);
    conferir(@"fila: mantém as outras chaves dos metadados", [metadadosDaAmostra(amostra)[@"Outro"] isEqual:@7], YES);
    rodarFila(no, entrada, amostra);
    conferir(@"fila: porta que já é a da fila não conta troca", g_remoteQueueRenders == 2 && g_remoteQueuePortRemaps == 1, YES);
    CFRelease(amostra);
}

static void filaNaoTroca(NSString *nome, NSString *porta, void (^preparar)(id grafo)) {
    recomecar();
    CMSampleBufferRef amostra = amostraDeImagem(porta ? @{@"PortType": porta} : nil);
    id grafo = [NSObject new];
    redirecionar(grafo);
    preparar(grafo);
    rodarFila(noDoGrafo(grafo), nil, amostra);
    BOOL mesmaPorta = porta ? [portaDaAmostra(amostra) isEqual:porta] : portaDaAmostra(amostra) == nil;
    conferir(nome, mesmaPorta && g_remoteQueueRenders == 1 && g_remoteQueuePortRemaps == 0 && chamadasDoOriginal == 1, YES);
    CFRelease(amostra);
}

static void filaNaoTrocaFora(void) {
    filaNaoTroca(@"fila: porta sem o prefixo OBSBridge não troca", @"PortTypeBack", ^(id grafo) {});
    filaNaoTroca(@"fila: prefixo no meio da porta não troca", @"XOBSBridgeBack", ^(id grafo) {});
    filaNaoTroca(@"fila: amostra sem metadados não troca", nil, ^(id grafo) {});
    filaNaoTroca(@"fila: grafo não redirecionado não troca", @"OBSBridgeBack", ^(id grafo) { [g_redirectedGraphs removeAllObjects]; });
    filaNaoTroca(@"fila: concessão vencida não troca", @"OBSBridgeBack", ^(id grafo) { concessao(NO); });
    filaNaoTroca(@"fila: porta da fila vazia não troca", @"OBSBridgeBack", ^(id grafo) { g_remoteQueuePortType = @""; });
    filaNaoTroca(@"fila: porta da fila ausente não troca", @"OBSBridgeBack", ^(id grafo) { g_remoteQueuePortType = nil; });
}

static void filaMetadadosInvalidos(void) {
    recomecar();
    id grafo = [NSObject new];
    redirecionar(grafo);
    CMSampleBufferRef texto = amostraDeImagem(nil);
    CMSetAttachment(texto, CFSTR("MetadataDictionary"), CFSTR("OBSBridgeBack"), kCMAttachmentMode_ShouldPropagate);
    rodarFila(noDoGrafo(grafo), nil, texto);
    conferir(@"fila: metadados que não são dicionário não trocam", g_remoteQueuePortRemaps == 0 && chamadasDoOriginal == 1, YES);
    CMSampleBufferRef semImagem = amostraDeControle(@{@"PortType": @"OBSBridgeBack"});
    rodarFila(noDoGrafo(grafo), nil, semImagem);
    conferir(@"fila: amostra sem imagem não troca", [portaDaAmostra(semImagem) isEqual:@"OBSBridgeBack"] && g_remoteQueuePortRemaps == 0 && chamadasDoOriginal == 2, YES);
    rodarFila(noDoGrafo(grafo), nil, NULL);
    conferir(@"fila: amostra nula é repassada ao original", g_remoteQueueRenders == 3 && g_remoteQueuePortRemaps == 0 && chamadasDoOriginal == 3, YES);
    CFRelease(texto);
    CFRelease(semImagem);
}

static NSException *excecaoDaFila(id grafo, NSString *porta) {
    CMSampleBufferRef amostra = amostraDeImagem(@{@"PortType": porta});
    NSException *capturada = nil;
    @try {
        rodarFila(noDoGrafo(grafo), nil, amostra);
    } @catch (NSException *excecao) {
        capturada = excecao;
    }
    CFRelease(amostra);
    return capturada;
}

static void filaEngoleAExcecao(void) {
    recomecar();
    id grafo = [NSObject new];
    redirecionar(grafo);
    excecaoDoOriginal = [NSException exceptionWithName:@"FalhaDeTeste" reason:@"sem memória" userInfo:nil];
    conferir(@"fila: engole a exceção quando o grafo é redirecionado", excecaoDaFila(grafo, @"OBSBridgeBack") == nil, YES);
    conferir(@"fila: conta a falha e guarda o erro", g_remoteQueueRenderFailures == 1 && [g_lastCommitError isEqual:@"queueSink FalhaDeTeste: sem memória"], YES);
    excecaoDoOriginal = [NSException exceptionWithName:@"SemMotivo" reason:nil userInfo:nil];
    conferir(@"fila: exceção sem motivo engolida", excecaoDaFila(grafo, @"OBSBridgeBack") == nil, YES);
    conferir(@"fila: exceção sem motivo guarda o erro com o motivo vazio", g_remoteQueueRenderFailures == 2 && [g_lastCommitError isEqual:@"queueSink SemMotivo: "], YES);
    concessao(NO);
    conferir(@"fila: engole a exceção do grafo redirecionado mesmo sem concessão", excecaoDaFila(grafo, @"OBSBridgeBack") == nil && g_remoteQueueRenderFailures == 3, YES);
}

static void filaRelancaAExcecao(void) {
    recomecar();
    excecaoDoOriginal = [NSException exceptionWithName:@"FalhaDeTeste" reason:@"sem memória" userInfo:nil];
    conferir(@"fila: relança a exceção quando o grafo não é redirecionado", excecaoDaFila([NSObject new], @"OBSBridgeBack") == excecaoDoOriginal, YES);
    conferir(@"fila: a exceção relançada não conta falha nem guarda erro", g_remoteQueueRenderFailures == 0 && g_lastCommitError == nil && g_remoteQueueRenders == 1, YES);
    id grafo = [NSObject new];
    redirecionar(grafo);
    conferir(@"fila: porta sem o prefixo OBSBridge relança mesmo em grafo redirecionado", excecaoDaFila(grafo, @"PortTypeBack") == excecaoDoOriginal, YES);
    conferir(@"fila: a exceção da porta sem prefixo também não conta falha", g_remoteQueueRenderFailures == 0 && g_lastCommitError == nil, YES);
}

static void esquecer(id grafo) {
    g_grafosEsquecidos = g_grafosEsquecidos ?: [NSMutableOrderedSet new];
    [g_grafosEsquecidos addObject:chaveDoGrafo(grafo)];
}

static void filaEngoleAExcecaoDoGrafoEsquecido(void) {
    recomecar();
    id grafo = [NSObject new];
    esquecer(grafo);
    excecaoDoOriginal = [NSException exceptionWithName:@"FalhaDeTeste" reason:@"grafo parado" userInfo:nil];
    conferir(@"fila: engole a exceção do grafo já esquecido, com a porta do sensor real", excecaoDaFila(grafo, @"PortTypeBack") == nil, YES);
    conferir(@"fila: conta o render do grafo esquecido e a falha", g_forgottenGraphRenders == 1 && g_remoteQueueRenderFailures == 1 && g_remoteQueuePortRemaps == 0, YES);
    conferir(@"fila: guarda o erro da fila do grafo esquecido", [g_lastCommitError isEqual:@"queueSink FalhaDeTeste: grafo parado"], YES);
    conferir(@"fila: engole a exceção do grafo esquecido com a porta do bridge", excecaoDaFila(grafo, @"OBSBridgeBack") == nil && g_forgottenGraphRenders == 2 && g_remoteQueuePortRemaps == 0, YES);
    concessao(NO);
    conferir(@"fila: engole a exceção do grafo esquecido mesmo sem concessão", excecaoDaFila(grafo, @"PortTypeBack") == nil && g_remoteQueueRenderFailures == 3, YES);
}

static void filaDoGrafoEsquecidoSemExcecao(void) {
    recomecar();
    id grafo = [NSObject new];
    esquecer(grafo);
    CMSampleBufferRef amostra = amostraDeImagem(@{@"PortType": @"PortTypeBack"});
    NoDeTeste *no = noDoGrafo(grafo);
    rodarFila(no, nil, amostra);
    conferir(@"fila: o grafo esquecido ainda chama o original e conta o render", chamadasDoOriginal == 1 && noRecebido == no && g_forgottenGraphRenders == 1 && g_remoteQueueRenders == 1, YES);
    conferir(@"fila: o grafo esquecido sem exceção não conta falha", g_remoteQueueRenderFailures == 0 && g_lastCommitError == nil, YES);
    rodarFila(noDoGrafo([NSObject new]), nil, amostra);
    conferir(@"fila: outro grafo que nunca foi esquecido não conta", g_forgottenGraphRenders == 1, YES);
    CFRelease(amostra);
}

static void filaDoGrafoQueNaoFoiEsquecidoRelanca(void) {
    recomecar();
    id esquecido = [NSObject new];
    id outro = [NSObject new];
    esquecer(esquecido);
    excecaoDoOriginal = [NSException exceptionWithName:@"FalhaDeTeste" reason:@"sem memória" userInfo:nil];
    conferir(@"fila: a exceção de outro grafo com porta do sensor real continua relançada", excecaoDaFila(outro, @"PortTypeBack") == excecaoDoOriginal, YES);
    conferir(@"fila: a exceção relançada de outro grafo não conta esquecido nem falha", g_forgottenGraphRenders == 0 && g_remoteQueueRenderFailures == 0, YES);
    [g_grafosEsquecidos removeObject:chaveDoGrafo(esquecido)];
    conferir(@"fila: o grafo que saiu da lista de esquecidos volta a relançar", excecaoDaFila(esquecido, @"PortTypeBack") == excecaoDoOriginal, YES);
}

int main(void) {
    @autoreleasepool {
        compressorConta();
        compressorRepassa();
        compressorGuardaAGravacao();
        compressorNaoGuardaFora();
        compressorSemEntrada();
        filaSemOriginal();
        filaTrocaAPorta();
        filaNaoTrocaFora();
        filaMetadadosInvalidos();
        filaEngoleAExcecao();
        filaRelancaAExcecao();
        filaEngoleAExcecaoDoGrafoEsquecido();
        filaDoGrafoEsquecidoSemExcecao();
        filaDoGrafoQueNaoFoiEsquecidoRelanca();
    }
    printf(falhas ? "SAIDAS: %d FALHAS\n" : "SAIDAS: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
