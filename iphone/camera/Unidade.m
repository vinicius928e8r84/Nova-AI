#import "Ponte.h"
#import <AudioToolbox/AudioToolbox.h>
#import <AudioUnit/AudioUnit.h>
#import <stdatomic.h>

#define ANEL_DA_UNIDADE 32768
#define MARCA_DO_ANEL (ANEL_DA_UNIDADE - 1)
#define MAIOR_BLOCO_DA_UNIDADE 16384
#define MAIOR_DE_UNIDADES 8
#define ENTRADA_DO_REMOTO 'rioc'
#define ENTRADA_COM_PROCESSAMENTO 'vpio'

static const double taxaDaFonteDePcm = 48000;

BOOL g_unidadePelaRede;
void (*g_destinoDoPcm)(const uint8_t *, NSUInteger);
unsigned long g_unidadeSubstituida;
unsigned long g_unidadeSilenciada;
unsigned long g_unidadeNaoTrocada;
unsigned long g_unidadeDescartadas;

static uint8_t anelDaUnidade[ANEL_DA_UNIDADE];
static _Atomic unsigned long cabecaDoAnel;
static _Atomic unsigned long peDoAnel;

static double faseDaUnidade;
static int16_t amostraAnteriorDaUnidade;
static int16_t amostraSeguinteDaUnidade;
static BOOL unidadeAlimentada;
static BOOL olhoCarregado;
static int16_t blocoDaUnidade[MAIOR_BLOCO_DA_UNIDADE];

OSStatus (*g_originalAudioUnitRender)(AudioUnit, AudioUnitRenderActionFlags *, const AudioTimeStamp *, UInt32, UInt32, AudioBufferList *);
OSStatus (*g_originalAudioUnitSetProperty)(AudioUnit, AudioUnitPropertyID, AudioUnitScope, AudioUnitElement, const void *, UInt32);
OSStatus (*g_originalAudioComponentInstanceNew)(AudioComponent, AudioUnit *);
OSStatus (*g_originalAudioComponentInstanceDispose)(AudioUnit);

typedef struct {
    AudioUnit unidade;
    BOOL eDeCaptura;
    BOOL temFormato;
    AudioStreamBasicDescription formato;
} UnidadeConhecida;

static UnidadeConhecida unidadesConhecidas[MAIOR_DE_UNIDADES];

static unsigned long ocupadoDoAnel(void) {
    unsigned long cabeca = atomic_load_explicit(&cabecaDoAnel, memory_order_acquire);
    unsigned long pe = atomic_load_explicit(&peDoAnel, memory_order_relaxed);
    return cabeca - pe;
}

void pcmDoMacParaUnidade(const uint8_t *bytes, NSUInteger tamanho) {
    if (tamanho > ANEL_DA_UNIDADE || tamanho > ANEL_DA_UNIDADE - ocupadoDoAnel()) {
        __atomic_add_fetch(&g_unidadeDescartadas, 1, __ATOMIC_RELAXED);
        return;
    }
    unsigned long cabeca = atomic_load_explicit(&cabecaDoAnel, memory_order_relaxed);
    for (NSUInteger i = 0; i < tamanho; i++) anelDaUnidade[(cabeca + i) & MARCA_DO_ANEL] = bytes[i];
    atomic_store_explicit(&cabecaDoAnel, cabeca + tamanho, memory_order_release);
}

static NSUInteger levarDoAnel(uint8_t *destino, NSUInteger pedido) {
    unsigned long disponivel = ocupadoDoAnel();
    NSUInteger levados = disponivel < (unsigned long)pedido ? (NSUInteger)disponivel : pedido;
    unsigned long pe = atomic_load_explicit(&peDoAnel, memory_order_relaxed);
    for (NSUInteger i = 0; i < levados; i++) destino[i] = anelDaUnidade[(pe + i) & MARCA_DO_ANEL];
    atomic_store_explicit(&peDoAnel, pe + levados, memory_order_release);
    return levados;
}

static int16_t amostraDaFonte(BOOL *secou) {
    uint8_t bytes[2] = {0, 0};
    if (levarDoAnel(bytes, 2) < 2) *secou = YES;
    return (int16_t)((uint16_t)bytes[0] | ((uint16_t)bytes[1] << 8));
}

static void gerarAmostras(int16_t *saida, NSUInteger quadros, double passo, BOOL *secou) {
    BOOL primeiroQuadro = !unidadeAlimentada;
    for (NSUInteger i = 0; i < quadros; i++) {
        if (!primeiroQuadro) {
            faseDaUnidade += passo;
            while (faseDaUnidade >= 1.0) {
                amostraAnteriorDaUnidade = olhoCarregado ? amostraSeguinteDaUnidade : amostraDaFonte(secou);
                olhoCarregado = NO;
                faseDaUnidade -= 1.0;
            }
        }
        if (!unidadeAlimentada) {
            amostraAnteriorDaUnidade = amostraDaFonte(secou);
            unidadeAlimentada = YES;
        }
        if (faseDaUnidade > 0 && !olhoCarregado) {
            amostraSeguinteDaUnidade = amostraDaFonte(secou);
            olhoCarregado = YES;
        }
        double valor = (double)amostraAnteriorDaUnidade;
        if (olhoCarregado) valor += (double)(amostraSeguinteDaUnidade - amostraAnteriorDaUnidade) * faseDaUnidade;
        saida[i] = (int16_t)(valor + (valor >= 0 ? 0.5 : -0.5));
        primeiroQuadro = NO;
    }
}

static UnidadeConhecida *unidadeConhecida(AudioUnit unidade) {
    for (int i = 0; i < MAIOR_DE_UNIDADES; i++)
        if (unidadesConhecidas[i].unidade == unidade && unidadesConhecidas[i].eDeCaptura)
            return &unidadesConhecidas[i];
    return NULL;
}

BOOL descricaoEhDeCaptura(const AudioComponentDescription *descricao) {
    if (!descricao || descricao->componentType != kAudioUnitType_Output) return NO;
    return descricao->componentSubType == ENTRADA_DO_REMOTO ||
        descricao->componentSubType == ENTRADA_COM_PROCESSAMENTO;
}

void registrarUnidadeDeCaptura(AudioUnit unidade) {
    if (!unidade || unidadeConhecida(unidade)) return;
    for (int i = 0; i < MAIOR_DE_UNIDADES; i++) {
        if (unidadesConhecidas[i].unidade) continue;
        memset(&unidadesConhecidas[i], 0, sizeof(UnidadeConhecida));
        unidadesConhecidas[i].unidade = unidade;
        unidadesConhecidas[i].eDeCaptura = YES;
        return;
    }
}

void esquecerUnidade(AudioUnit unidade) {
    for (int i = 0; i < MAIOR_DE_UNIDADES; i++)
        if (unidadesConhecidas[i].unidade == unidade) memset(&unidadesConhecidas[i], 0, sizeof(UnidadeConhecida));
}

void guardarFormatoDaUnidade(AudioUnit unidade, const AudioStreamBasicDescription *formato) {
    UnidadeConhecida *conhecida = unidadeConhecida(unidade);
    if (!conhecida || !formato) return;
    memcpy(&conhecida->formato, formato, sizeof(AudioStreamBasicDescription));
    conhecida->temFormato = YES;
}

OSStatus unidadeNovaHook(AudioComponent componente, AudioUnit *unidade) {
    OSStatus status = g_originalAudioComponentInstanceNew(componente, unidade);
    if (status || !unidade || !*unidade) return status;
    AudioComponentDescription descricao;
    if (AudioComponentGetDescription(componente, &descricao)) return status;
    if (descricaoEhDeCaptura(&descricao)) registrarUnidadeDeCaptura(*unidade);
    return status;
}

OSStatus unidadeDisposeHook(AudioUnit unidade) {
    esquecerUnidade(unidade);
    return g_originalAudioComponentInstanceDispose(unidade);
}

OSStatus unidadeSetPropertyHook(AudioUnit unidade, AudioUnitPropertyID propriedade, AudioUnitScope escopo,
    AudioUnitElement elemento, const void *dados, UInt32 tamanho) {
    OSStatus status = g_originalAudioUnitSetProperty(unidade, propriedade, escopo, elemento, dados, tamanho);
    if (status || propriedade != kAudioUnitProperty_StreamFormat || !dados ||
        tamanho < sizeof(AudioStreamBasicDescription)) return status;
    guardarFormatoDaUnidade(unidade, dados);
    return status;
}

static BOOL formatoDaUnidadeServe(const AudioStreamBasicDescription *formato) {
    if (!formato || formato->mFormatID != kAudioFormatLinearPCM) return NO;
    if (formato->mChannelsPerFrame < 1 || formato->mChannelsPerFrame > 2) return NO;
    if (!(formato->mFormatFlags & kAudioFormatFlagIsPacked)) return NO;
    if (formato->mFormatFlags & kAudioFormatFlagIsFloat) return formato->mBitsPerChannel == 32;
    return (formato->mFormatFlags & kAudioFormatFlagIsSignedInteger) && formato->mBitsPerChannel == 16;
}

static double passoDaUnidade(const AudioStreamBasicDescription *formato) {
    double taxa = formato->mSampleRate > 0 ? formato->mSampleRate : taxaDaFonteDePcm;
    return taxaDaFonteDePcm / taxa;
}

static void escreverSerie(void *destino, BOOL ponto, NSUInteger inicio, NSUInteger passo, UInt32 quadros, const int16_t *amostras) {
    if (ponto) {
        float *alvo = destino;
        for (UInt32 i = 0; i < quadros; i++) alvo[inicio + i * passo] = (float)amostras[i] / 32768.0f;
    } else {
        int16_t *alvo = destino;
        for (UInt32 i = 0; i < quadros; i++) alvo[inicio + i * passo] = amostras[i];
    }
}

static void escreverNosBlocos(const AudioStreamBasicDescription *formato, AudioBufferList *blocos, UInt32 quadros, const int16_t *amostras) {
    BOOL ponto = (formato->mFormatFlags & kAudioFormatFlagIsFloat) != 0;
    if (formato->mFormatFlags & kAudioFormatFlagIsNonInterleaved) {
        for (UInt32 canal = 0; canal < blocos->mNumberBuffers; canal++)
            escreverSerie(blocos->mBuffers[canal].mData, ponto, 0, 1, quadros, amostras);
        return;
    }
    for (UInt32 canal = 0; canal < formato->mChannelsPerFrame; canal++)
        escreverSerie(blocos->mBuffers[0].mData, ponto, canal, formato->mChannelsPerFrame, quadros, amostras);
}

static void trocarSomDaUnidade(UnidadeConhecida *conhecida, AudioBufferList *blocos, UInt32 quadros) {
    BOOL secou = NO;
    gerarAmostras(blocoDaUnidade, quadros, passoDaUnidade(&conhecida->formato), &secou);
    if (secou) __atomic_add_fetch(&g_unidadeSilenciada, 1, __ATOMIC_RELAXED);
    escreverNosBlocos(&conhecida->formato, blocos, quadros, blocoDaUnidade);
    __atomic_add_fetch(&g_unidadeSubstituida, 1, __ATOMIC_RELAXED);
}

OSStatus unidadeRenderHook(AudioUnit unidade, AudioUnitRenderActionFlags *marcas, const AudioTimeStamp *tempo,
    UInt32 barramento, UInt32 quadros, AudioBufferList *blocos) {
    OSStatus status = g_originalAudioUnitRender(unidade, marcas, tempo, barramento, quadros, blocos);
    if (status || barramento != 1 || !blocos || blocos->mNumberBuffers < 1) return status;
    if (!leaseValid() || !g_audioInjection) return status;
    UnidadeConhecida *conhecida = unidadeConhecida(unidade);
    if (!conhecida || !conhecida->temFormato || !formatoDaUnidadeServe(&conhecida->formato) ||
        quadros < 1 || quadros > MAIOR_BLOCO_DA_UNIDADE) {
        __atomic_add_fetch(&g_unidadeNaoTrocada, 1, __ATOMIC_RELAXED);
        return status;
    }
    trocarSomDaUnidade(conhecida, blocos, quadros);
    return status;
}

void limparUnidade(void) {
    atomic_store(&cabecaDoAnel, 0);
    atomic_store(&peDoAnel, 0);
    faseDaUnidade = 0;
    amostraAnteriorDaUnidade = 0;
    amostraSeguinteDaUnidade = 0;
    unidadeAlimentada = NO;
    olhoCarregado = NO;
}

void instalarGanchosDaUnidade(void) {
    MSHookFunction((void *)AudioUnitRender, (void *)unidadeRenderHook, (void **)&g_originalAudioUnitRender);
    MSHookFunction((void *)AudioUnitSetProperty, (void *)unidadeSetPropertyHook, (void **)&g_originalAudioUnitSetProperty);
    MSHookFunction((void *)AudioComponentInstanceNew, (void *)unidadeNovaHook, (void **)&g_originalAudioComponentInstanceNew);
    MSHookFunction((void *)AudioComponentInstanceDispose, (void *)unidadeDisposeHook, (void **)&g_originalAudioComponentInstanceDispose);
}

static NSString *const kStatusDaUnidade = @"/var/tmp/obs-graph-bridge-unidade.json";

static UnidadeConhecida *capturaComFormato(void) {
    for (int i = 0; i < MAIOR_DE_UNIDADES; i++)
        if (unidadesConhecidas[i].eDeCaptura && unidadesConhecidas[i].temFormato) return &unidadesConhecidas[i];
    return NULL;
}

static NSUInteger unidadesDeCaptura(void) {
    NSUInteger total = 0;
    for (int i = 0; i < MAIOR_DE_UNIDADES; i++) total += unidadesConhecidas[i].eDeCaptura ? 1 : 0;
    return total;
}

static NSDictionary *estadoDaUnidade(void) {
    UnidadeConhecida *conhecida = capturaComFormato();
    AudioStreamBasicDescription *formato = conhecida ? &conhecida->formato : NULL;
    return @{
        @"pid": @([NSProcessInfo processInfo].processIdentifier),
        @"enabled": @(leaseValid()), @"audioInjection": @(g_audioInjection),
        @"unidadesDeCaptura": @(unidadesDeCaptura()),
        @"taxaDoAlvo": @(formato ? formato->mSampleRate : 0),
        @"canaisDoAlvo": @(formato ? formato->mChannelsPerFrame : 0),
        @"flutuante": @(formato && (formato->mFormatFlags & kAudioFormatFlagIsFloat) != 0),
        @"unidadeReplaced": @(g_unidadeSubstituida), @"unidadeSilenced": @(g_unidadeSilenciada),
        @"unidadeUnreplaced": @(g_unidadeNaoTrocada), @"unidadeDropped": @(g_unidadeDescartadas),
        @"audioPcmFetchFailures": @(g_pcmFalhasDeBusca)
    };
}

void saveStatusDaUnidade(void) {
    [g_lock lock];
    NSDictionary *status = estadoDaUnidade();
    [g_lock unlock];
    NSData *json = [NSJSONSerialization dataWithJSONObject:status options:NSJSONWritingPrettyPrinted error:nil];
    [json writeToFile:kStatusDaUnidade options:NSDataWritingAtomic error:nil];
}

void iniciarUnidade(void) {
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_audioPackets = [NSMutableArray new];
    NSURLSessionConfiguration *configuracao = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    configuracao.timeoutIntervalForRequest = 0.7;
    g_audioSession = [NSURLSession sessionWithConfiguration:configuracao];
    g_unidadePelaRede = YES;
    g_destinoDoPcm = pcmDoMacParaUnidade;
    instalarGanchosDaUnidade();
    dispatch_queue_t fila = dispatch_queue_create("com.aquiles.obsgraphbridge.unidade", DISPATCH_QUEUE_SERIAL);
    dispatch_source_t statusTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, fila);
    dispatch_source_set_timer(statusTimer, DISPATCH_TIME_NOW, NSEC_PER_SEC, NSEC_PER_SEC / 10);
    dispatch_source_set_event_handler(statusTimer, ^{ readControl(); saveStatusDaUnidade(); });
    dispatch_resume(statusTimer);
    dispatch_source_t audioTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, fila);
    dispatch_source_set_timer(audioTimer, DISPATCH_TIME_NOW, NSEC_PER_MSEC * 40, NSEC_PER_MSEC * 10);
    dispatch_source_set_event_handler(audioTimer, ^{ fetchPcm(); });
    dispatch_resume(audioTimer);
}
