#import "Ponte.h"

unsigned long g_compressorImageSamples;
unsigned long g_compressorControlSamples;
void (*g_originalCompressorRender)(id, SEL, CMSampleBufferRef, id);
void (*g_originalQueueSinkRender)(id, SEL, CMSampleBufferRef, id);
unsigned long g_remoteQueueRenders;
unsigned long g_remoteQueuePortRemaps;
unsigned long g_remoteQueueRenderFailures;
unsigned long g_forgottenGraphRenders;

static void contarAmostraDoCompressor(CMSampleBufferRef sample) {
    if (sample && CMSampleBufferGetImageBuffer(sample))
        __atomic_add_fetch(&g_compressorImageSamples, 1, __ATOMIC_RELAXED);
    else
        __atomic_add_fetch(&g_compressorControlSamples, 1, __ATOMIC_RELAXED);
}

static BOOL formatoDaGravacaoEmHD(NSString *formato) {
    return [formato containsString:@"1920 x 1080"] && [formato containsString:@"420v"];
}

static BOOL entradaDaGravacaoEmHD(id input) {
    NSString *formato = [getObject(input, "liveFormat") description];
    if (!input || !g_videoInjection) return NO;
    return formatoDaGravacaoEmHD(formato);
}

static BOOL grafoEstaRedirecionado(id graph) {
    return [g_redirectedGraphs containsObject:[NSValue valueWithPointer:(__bridge const void *)graph]];
}

static BOOL grafoRedirecionadoComConcessao(id graph) {
    if (!leaseValid()) return NO;
    return grafoEstaRedirecionado(graph);
}

static OBSBridgeContext *contextoMestreDoGrafo(id graph) {
    for (OBSBridgeContext *ctx in g_contexts.allValues)
        if (ctx.graph == graph && ctx.masterSource) return ctx;
    return nil;
}

static void guardarEntradaDaGravacao(id node, id input) {
    id graph = getObject(node, "graph");
    [g_lock lock];
    OBSBridgeContext *ctx = grafoRedirecionadoComConcessao(graph) ? contextoMestreDoGrafo(graph) : nil;
    ctx.recordCompressor = node;
    ctx.recordInput = input;
    [g_lock unlock];
}

void bridgeCompressorRender(id node, SEL selector, CMSampleBufferRef sample, id input) {
    contarAmostraDoCompressor(sample);
    if (entradaDaGravacaoEmHD(input)) guardarEntradaDaGravacao(node, input);
    g_originalCompressorRender(node, selector, sample, input);
}

static NSDictionary *metadadosDaImagem(CMSampleBufferRef sample) {
    if (!sample || !CMSampleBufferGetImageBuffer(sample)) return nil;
    NSDictionary *metadata = (__bridge NSDictionary *)CMGetAttachment(sample, CFSTR("MetadataDictionary"), NULL);
    return [metadata isKindOfClass:[NSDictionary class]] ? metadata : nil;
}

static NSString *portaDoBridge(NSDictionary *metadata) {
    id port = metadata[@"PortType"];
    return [port isKindOfClass:[NSString class]] && [port hasPrefix:@"OBSBridge"] ? port : nil;
}

typedef struct {
    BOOL redirecionado;
    BOOL esquecido;
} SituacaoDoGrafoDaFila;

static NSString *portaDaFilaDoGrafo(id graph) {
    NSString *camera = contextoMestreDoGrafo(graph).portaDaCamera;
    return portaEhFrontal(camera) ? camera : g_remoteQueuePortType;
}

static SituacaoDoGrafoDaFila situacaoDoGrafoDaFila(id graph, NSString **portType) {
    [g_lock lock];
    SituacaoDoGrafoDaFila situacao = {grafoEstaRedirecionado(graph), grafoJaEsquecido(graph)};
    if (situacao.redirecionado && leaseValid()) *portType = portaDaFilaDoGrafo(graph);
    if (situacao.esquecido) g_forgottenGraphRenders++;
    [g_lock unlock];
    return situacao;
}

static BOOL portaPrecisaTrocar(NSString *port, NSString *portType) {
    return [portType length] > 0 && ![port isEqualToString:portType];
}

static void trocarPortaDaAmostra(CMSampleBufferRef sample, NSDictionary *metadata, NSString *portType) {
    NSMutableDictionary *rewritten = [metadata mutableCopy];
    rewritten[@"PortType"] = portType;
    CMSetAttachment(sample, CFSTR("MetadataDictionary"),
        (__bridge CFTypeRef)rewritten, kCMAttachmentMode_ShouldPropagate);
    __atomic_add_fetch(&g_remoteQueuePortRemaps, 1, __ATOMIC_RELAXED);
}

static BOOL prepararAmostraDaFila(id node, CMSampleBufferRef sample) {
    NSDictionary *metadata = metadadosDaImagem(sample);
    NSString *port = portaDoBridge(metadata);
    NSString *portType = nil;
    SituacaoDoGrafoDaFila situacao = situacaoDoGrafoDaFila(getObject(node, "graph"), &portType);
    if (port && portaPrecisaTrocar(port, portType)) trocarPortaDaAmostra(sample, metadata, portType);
    return (port && situacao.redirecionado) || situacao.esquecido;
}

static void registrarFalhaDaFila(NSException *exception) {
    __atomic_add_fetch(&g_remoteQueueRenderFailures, 1, __ATOMIC_RELAXED);
    [g_lock lock];
    g_lastCommitError = [NSString stringWithFormat:@"queueSink %@: %@",
        exception.name, exception.reason ?: @""];
    [g_lock unlock];
}

void bridgeQueueSinkRender(id node, SEL selector, CMSampleBufferRef sample, id input) {
    if (!g_originalQueueSinkRender) return;
    @autoreleasepool {
        __atomic_add_fetch(&g_remoteQueueRenders, 1, __ATOMIC_RELAXED);
        substituirPcmDaFila(sample);
        BOOL redirected = prepararAmostraDaFila(node, sample);
        @try {
            g_originalQueueSinkRender(node, selector, sample, input);
        } @catch (NSException *exception) {
            if (!redirected) @throw;
            registrarFalhaDaFila(exception);
        }
    }
}
