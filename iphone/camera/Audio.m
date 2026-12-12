#import "Ponte.h"

unsigned long long g_audioSequence;
static BOOL g_audioFetchPending;
NSURLSession *g_audioSession;
unsigned long g_audioReplaced;
unsigned long g_audioDropped;
unsigned long g_audioFetchFailures;
void (*g_originalMovieSinkRender)(id, SEL, CMSampleBufferRef, id);

typedef void (*ConclusaoDeBusca)(NSData *, NSInteger);

static NSMutableData *g_filaDePcm;
static unsigned long long g_sequenciaDePcm;
static BOOL g_buscaDePcmPendente;
unsigned long g_pcmSubstituido;
unsigned long g_pcmSilenciado;
unsigned long g_pcmNaoTrocado;
unsigned long g_pcmFalhasDeBusca;

static const NSUInteger buscaDePcmAbaixoDe = 9600;
static const NSUInteger maiorFilaDePcm = 19200;
static const NSUInteger maiorQuadroDePcm = 8192;
static const Float64 taxaDoPcmDaFila = 48000;
static const NSUInteger buscaDeAudioAbaixoDe = 5;
static const NSUInteger maiorFilaDeAudio = 6;
static const uint8_t silencioDeAudio[] = {0x01, 0x18, 0x20, 0x07};

static BOOL podeBuscarAudio(void) {
    if (!leaseValid() || !g_audioInjection) return NO;
    return !g_audioFetchPending && g_audioPackets.count < buscaDeAudioAbaixoDe;
}

static BOOL respostaDeAudioValida(NSData *data, NSInteger status) {
    if (status != 200 || data.length < 4) return NO;
    return !memcmp(data.bytes, "OBA1", 4);
}

static unsigned long long sequenciaDoQuadro(const uint8_t *bytes) {
    unsigned long long sequencia = 0;
    for (int i = 0; i < 8; i++) sequencia = (sequencia << 8) | bytes[i];
    return sequencia;
}

static BOOL quadroDeAudioCabe(NSUInteger tamanho, NSUInteger restante) {
    if (!tamanho || tamanho > 8192) return NO;
    return tamanho <= restante;
}

static BOOL audioAindaPodeEntrar(unsigned long long sequencia) {
    if (sequencia <= g_audioSequence) return NO;
    return leaseValid() && g_audioInjection;
}

static void guardarPacoteDeAudio(unsigned long long sequencia, const uint8_t *bytes, NSUInteger tamanho) {
    if (!audioAindaPodeEntrar(sequencia)) return;
    [g_audioPackets addObject:[NSData dataWithBytes:bytes length:tamanho]];
    g_audioSequence = sequencia;
}

static void guardarQuadrosDeAudio(NSData *data) {
    const uint8_t *bytes = data.bytes;
    NSUInteger offset = 4;
    while (offset + 10 <= data.length) {
        unsigned long long sequencia = sequenciaDoQuadro(bytes + offset);
        NSUInteger tamanho = ((NSUInteger)bytes[offset + 8] << 8) | bytes[offset + 9];
        offset += 10;
        if (!quadroDeAudioCabe(tamanho, data.length - offset)) break;
        guardarPacoteDeAudio(sequencia, bytes + offset, tamanho);
        offset += tamanho;
    }
    while (g_audioPackets.count > maiorFilaDeAudio) [g_audioPackets removeObjectAtIndex:0];
}

static void concluirBuscaDeAudio(NSData *data, NSInteger status) {
    [g_lock lock];
    g_audioFetchPending = NO;
    if (respostaDeAudioValida(data, status)) guardarQuadrosDeAudio(data);
    else g_audioFetchFailures++;
    [g_lock unlock];
}

static NSInteger statusDaResposta(NSURLResponse *response, NSError *error) {
    if (error || ![response isKindOfClass:[NSHTTPURLResponse class]]) return 0;
    return ((NSHTTPURLResponse *)response).statusCode;
}

static void buscarAudioPeloSocket(NSString *socketPath, NSString *audioPath, ConclusaoDeBusca concluir) {
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSData *data = httpGetOverUnix(socketPath, audioPath, 0.7, 32*8192);
        concluir(data, data ? 200 : 0);
    });
}

static void buscarAudioPelaRede(NSURL *frameURL, NSString *audioPath, ConclusaoDeBusca concluir) {
    NSString *urlText = [NSString stringWithFormat:@"http://%@:%@%@", frameURL.host, frameURL.port, audioPath];
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:urlText]];
    request.timeoutInterval = 0.7;
    [[g_audioSession dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        concluir(data, statusDaResposta(response, error));
    }] resume];
}

static void buscarRecurso(NSString *recurso, unsigned long long depois, NSString *frameURLText, NSString *socketPath, ConclusaoDeBusca concluir) {
    NSURL *frameURL = [NSURL URLWithString:frameURLText];
    NSString *caminho = [[[frameURL path] stringByReplacingOccurrencesOfString:@"/frame.jpg" withString:recurso]
                         stringByAppendingFormat:@"?after=%llu", depois];
    if (socketPath.length && !g_unidadePelaRede) buscarAudioPeloSocket(socketPath, caminho, concluir);
    else buscarAudioPelaRede(frameURL, caminho, concluir);
}

void fetchAudio(void) {
    [g_lock lock];
    if (!podeBuscarAudio()) { [g_lock unlock]; return; }
    g_audioFetchPending = YES;
    unsigned long long after = g_audioSequence;
    NSString *frameURLText = [g_url copy];
    NSString *socketPath = [g_socket copy];
    [g_lock unlock];
    buscarRecurso(@"/audio", after, frameURLText, socketPath, concluirBuscaDeAudio);
}

static NSMutableData *filaDePcm(void) {
    if (!g_filaDePcm) g_filaDePcm = [NSMutableData data];
    return g_filaDePcm;
}

void limparFilaDePcm(void) {
    [filaDePcm() setLength:0];
    g_sequenciaDePcm = 0;
}

static BOOL podeBuscarPcm(void) {
    if (!leaseValid() || !g_audioInjection) return NO;
    return !g_buscaDePcmPendente && filaDePcm().length < buscaDePcmAbaixoDe;
}

static BOOL respostaDePcmValida(NSData *data, NSInteger status) {
    if (status != 200 || data.length < 4) return NO;
    return !memcmp(data.bytes, "OBP1", 4);
}

static BOOL quadroDePcmCabe(NSUInteger tamanho, NSUInteger restante) {
    if (!tamanho || tamanho % 2 || tamanho > maiorQuadroDePcm) return NO;
    return tamanho <= restante;
}

static void guardarBlocoDePcm(unsigned long long sequencia, const uint8_t *bytes, NSUInteger tamanho) {
    if (sequencia <= g_sequenciaDePcm) return;
    if (!leaseValid() || !g_audioInjection) return;
    g_sequenciaDePcm = sequencia;
    if (g_destinoDoPcm) {
        g_destinoDoPcm(bytes, tamanho);
        return;
    }
    [filaDePcm() appendBytes:bytes length:tamanho];
}

static void guardarQuadrosDePcm(NSData *data) {
    const uint8_t *bytes = data.bytes;
    NSUInteger deslocamento = 4;
    while (deslocamento + 10 <= data.length) {
        unsigned long long sequencia = sequenciaDoQuadro(bytes + deslocamento);
        NSUInteger tamanho = ((NSUInteger)bytes[deslocamento + 8] << 8) | bytes[deslocamento + 9];
        deslocamento += 10;
        if (!quadroDePcmCabe(tamanho, data.length - deslocamento)) break;
        guardarBlocoDePcm(sequencia, bytes + deslocamento, tamanho);
        deslocamento += tamanho;
    }
    NSUInteger excesso = filaDePcm().length > maiorFilaDePcm ? filaDePcm().length - maiorFilaDePcm : 0;
    if (excesso) [filaDePcm() replaceBytesInRange:NSMakeRange(0, excesso) withBytes:NULL length:0];
}

static void concluirBuscaDePcm(NSData *data, NSInteger status) {
    [g_lock lock];
    g_buscaDePcmPendente = NO;
    if (respostaDePcmValida(data, status)) guardarQuadrosDePcm(data);
    else g_pcmFalhasDeBusca++;
    [g_lock unlock];
}

void fetchPcm(void) {
    [g_lock lock];
    if (!podeBuscarPcm()) { [g_lock unlock]; return; }
    g_buscaDePcmPendente = YES;
    unsigned long long depois = g_sequenciaDePcm;
    NSString *frameURLText = [g_url copy];
    NSString *socketPath = [g_socket copy];
    [g_lock unlock];
    buscarRecurso(@"/pcm", depois, frameURLText, socketPath, concluirBuscaDePcm);
}

static void copyAudioAttachment(const void *key, const void *value, void *context) {
    CFDictionarySetValue((CFMutableDictionaryRef)context, key, value);
}

static CMBlockBufferRef blocoDoPacoteDeAudio(NSData *packet) {
    CMBlockBufferRef block = NULL;
    OSStatus status = CMBlockBufferCreateWithMemoryBlock(kCFAllocatorDefault, NULL, packet.length,
        kCFAllocatorDefault, NULL, 0, packet.length, 0, &block);
    if (status || !block) return NULL;
    if (CMBlockBufferReplaceDataBytes(packet.bytes, block, 0, packet.length)) { CFRelease(block); return NULL; }
    return block;
}

static CMSampleBufferRef amostraComBloco(CMSampleBufferRef original, CMBlockBufferRef block, size_t size) {
    CMSampleTimingInfo timing = {0};
    if (CMSampleBufferGetSampleTimingInfo(original, 0, &timing)) return NULL;
    CMSampleBufferRef replacement = NULL;
    OSStatus status = CMSampleBufferCreateReady(kCFAllocatorDefault, block, CMSampleBufferGetFormatDescription(original),
        1, 1, &timing, 1, &size, &replacement);
    return status ? NULL : replacement;
}

static BOOL temAnexosDeAmostra(CFArrayRef attachments) {
    return attachments && CFArrayGetCount(attachments);
}

static void copiarAnexosDaAmostra(CMSampleBufferRef original, CMSampleBufferRef replacement) {
    CFArrayRef from = CMSampleBufferGetSampleAttachmentsArray(original, false);
    CFArrayRef to = CMSampleBufferGetSampleAttachmentsArray(replacement, true);
    if (!temAnexosDeAmostra(from) || !temAnexosDeAmostra(to)) return;
    CFDictionaryRef source = CFArrayGetValueAtIndex(from, 0);
    CFMutableDictionaryRef target = (CFMutableDictionaryRef)CFArrayGetValueAtIndex(to, 0);
    CFDictionaryApplyFunction(source, copyAudioAttachment, target);
}

static CMSampleBufferRef sampleWithAudioPacket(CMSampleBufferRef original, NSData *packet) {
    if (!CMSampleBufferGetFormatDescription(original) || !packet.length) return NULL;
    CMBlockBufferRef block = blocoDoPacoteDeAudio(packet);
    if (!block) return NULL;
    CMSampleBufferRef replacement = amostraComBloco(original, block, packet.length);
    CFRelease(block);
    if (replacement) copiarAnexosDaAmostra(original, replacement);
    return replacement;
}

static BOOL amostraAacDeAudio(CMSampleBufferRef sample) {
    CMFormatDescriptionRef format = sample ? CMSampleBufferGetFormatDescription(sample) : NULL;
    if (!format) return NO;
    if (CMFormatDescriptionGetMediaType(format) != kCMMediaType_Audio) return NO;
    return CMFormatDescriptionGetMediaSubType(format) == 'aac ';
}

static void contarAudioDescartado(void) {
    __atomic_add_fetch(&g_audioDropped, 1, __ATOMIC_RELAXED);
}

static BOOL injecaoDeAudioAtiva(id graph) {
    if (!leaseValid() || !g_audioInjection) return NO;
    return [g_redirectedGraphs containsObject:[NSValue valueWithPointer:(__bridge const void *)graph]];
}

static NSData *proximoPacoteOuSilencio(void) {
    if (!g_audioPackets.count) {
        contarAudioDescartado();
        return [NSData dataWithBytes:silencioDeAudio length:sizeof(silencioDeAudio)];
    }
    NSData *packet = g_audioPackets.firstObject;
    [g_audioPackets removeObjectAtIndex:0];
    return packet;
}

static NSData *pacoteParaSubstituir(id graph) {
    [g_lock lock];
    NSData *packet = injecaoDeAudioAtiva(graph) ? proximoPacoteOuSilencio() : nil;
    [g_lock unlock];
    return packet;
}

void bridgeMovieSinkRender(id node, SEL selector, CMSampleBufferRef sample, id input) {
    if (!g_originalMovieSinkRender) return;
    NSData *packet = amostraAacDeAudio(sample) ? pacoteParaSubstituir(getObject(node, "graph")) : nil;
    if (!packet) { g_originalMovieSinkRender(node, selector, sample, input); return; }
    CMSampleBufferRef replacement = sampleWithAudioPacket(sample, packet);
    if (!replacement) { contarAudioDescartado(); return; }
    g_originalMovieSinkRender(node, selector, replacement, input);
    __atomic_add_fetch(&g_audioReplaced, 1, __ATOMIC_RELAXED);
    CFRelease(replacement);
}

static BOOL formatoDePcmDaFila(const AudioStreamBasicDescription *formato) {
    if (!formato || formato->mFormatID != kAudioFormatLinearPCM) return NO;
    if (formato->mFormatFlags & kAudioFormatFlagIsFloat) return NO;
    return formato->mSampleRate == taxaDoPcmDaFila && formato->mChannelsPerFrame == 1 && formato->mBitsPerChannel == 16;
}

static BOOL amostraDePcmDaFila(CMSampleBufferRef sample) {
    CMFormatDescriptionRef format = sample ? CMSampleBufferGetFormatDescription(sample) : NULL;
    if (!format || CMFormatDescriptionGetMediaType(format) != kCMMediaType_Audio) return NO;
    return formatoDePcmDaFila(CMAudioFormatDescriptionGetStreamBasicDescription(format));
}

static BOOL algumGrafoComInjecaoDeAudio(void) {
    if (!leaseValid() || !g_audioInjection) return NO;
    return g_redirectedGraphs.count > 0;
}

static NSData *pcmParaSubstituir(size_t tamanho) {
    [g_lock lock];
    NSMutableData *saida = nil;
    if (algumGrafoComInjecaoDeAudio()) {
        NSUInteger levados = MIN((NSUInteger)tamanho, filaDePcm().length);
        saida = [NSMutableData dataWithLength:tamanho];
        if (levados) memcpy(saida.mutableBytes, filaDePcm().bytes, levados);
        [filaDePcm() replaceBytesInRange:NSMakeRange(0, levados) withBytes:NULL length:0];
        if (levados < tamanho) __atomic_add_fetch(&g_pcmSilenciado, 1, __ATOMIC_RELAXED);
    }
    [g_lock unlock];
    return saida;
}

void substituirPcmDaFila(CMSampleBufferRef sample) {
    if (!amostraDePcmDaFila(sample)) return;
    CMBlockBufferRef bloco = CMSampleBufferGetDataBuffer(sample);
    size_t tamanho = bloco ? CMBlockBufferGetDataLength(bloco) : 0;
    if (!tamanho || tamanho % 2) return;
    NSData *pcm = pcmParaSubstituir(tamanho);
    if (!pcm) return;
    if (CMBlockBufferReplaceDataBytes(pcm.bytes, bloco, 0, tamanho)) { __atomic_add_fetch(&g_pcmNaoTrocado, 1, __ATOMIC_RELAXED); return; }
    __atomic_add_fetch(&g_pcmSubstituido, 1, __ATOMIC_RELAXED);
}
