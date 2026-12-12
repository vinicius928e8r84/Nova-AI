#import "Ponte.h"
#import <math.h>

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

static int falhas = 0;

static void conferir(NSString *nome, BOOL obtido, BOOL esperado) {
    BOOL ok = obtido == esperado;
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (!ok) falhas++;
}

static AudioUnit unidadeA = (AudioUnit)0x1111;
static AudioUnit unidadeB = (AudioUnit)0x2222;
static AudioUnit unidadeC = (AudioUnit)0x3333;

static OSStatus renderFalso(AudioUnit unidade, AudioUnitRenderActionFlags *marcas, const AudioTimeStamp *tempo,
    UInt32 barramento, UInt32 quadros, AudioBufferList *blocos) { return 0; }

static OSStatus setPropertyFalso(AudioUnit unidade, AudioUnitPropertyID propriedade, AudioUnitScope escopo,
    AudioUnitElement elemento, const void *dados, UInt32 tamanho) { return 0; }

static OSStatus setPropertyComErro(AudioUnit unidade, AudioUnitPropertyID propriedade, AudioUnitScope escopo,
    AudioUnitElement elemento, const void *dados, UInt32 tamanho) { return 7; }

static OSStatus unidadeNovaFalsa(AudioComponent componente, AudioUnit *unidade) { return 0; }

static OSStatus unidadeDisposeFalsa(AudioUnit unidade) { return 0; }

static void concessao(BOOL ativa) {
    g_enabled = ativa;
    g_faulted = NO;
    g_continuous = NO;
    g_expires = ativa ? [[NSDate date] timeIntervalSince1970] + 60 : 0;
}

static void recomecar(void) {
    g_lock = [NSRecursiveLock new];
    concessao(YES);
    g_audioInjection = YES;
    g_originalAudioUnitRender = renderFalso;
    g_originalAudioUnitSetProperty = setPropertyFalso;
    g_originalAudioComponentInstanceNew = unidadeNovaFalsa;
    g_originalAudioComponentInstanceDispose = unidadeDisposeFalsa;
    esquecerUnidade(unidadeA);
    esquecerUnidade(unidadeB);
    esquecerUnidade(unidadeC);
    limparUnidade();
    g_unidadeSubstituida = 0;
    g_unidadeSilenciada = 0;
    g_unidadeNaoTrocada = 0;
    g_unidadeDescartadas = 0;
    g_pcmFalhasDeBusca = 0;
}

static AudioStreamBasicDescription descricaoDe(Float64 taxa, UInt32 canais, UInt32 bits, BOOL ponto, BOOL entrelacado) {
    AudioStreamBasicDescription descricao;
    memset(&descricao, 0, sizeof(descricao));
    descricao.mSampleRate = taxa;
    descricao.mFormatID = kAudioFormatLinearPCM;
    descricao.mChannelsPerFrame = canais;
    descricao.mFramesPerPacket = 1;
    descricao.mBitsPerChannel = bits;
    descricao.mBytesPerFrame = canais * bits / 8;
    descricao.mBytesPerPacket = descricao.mBytesPerFrame;
    descricao.mFormatFlags = kAudioFormatFlagIsPacked;
    if (ponto) descricao.mFormatFlags |= kAudioFormatFlagIsFloat;
    else descricao.mFormatFlags |= kAudioFormatFlagIsSignedInteger;
    if (!entrelacado) descricao.mFormatFlags |= kAudioFormatFlagIsNonInterleaved;
    return descricao;
}

static AudioBufferList *blocosDe(NSUInteger numero, NSUInteger bytesPorBloco, uint8_t valor) {
    AudioBufferList *blocos = malloc(sizeof(AudioBufferList) + (numero - 1) * sizeof(AudioBuffer));
    blocos->mNumberBuffers = (UInt32)numero;
    for (NSUInteger i = 0; i < numero; i++) {
        blocos->mBuffers[i].mNumberChannels = 1;
        blocos->mBuffers[i].mDataByteSize = (UInt32)bytesPorBloco;
        blocos->mBuffers[i].mData = malloc(bytesPorBloco);
        memset(blocos->mBuffers[i].mData, valor, bytesPorBloco);
    }
    return blocos;
}

static void liberarBlocos(AudioBufferList *blocos) {
    for (NSUInteger i = 0; i < blocos->mNumberBuffers; i++) free(blocos->mBuffers[i].mData);
    free(blocos);
}

static void prepararCaptura(AudioUnit unidade, AudioStreamBasicDescription formato) {
    registrarUnidadeDeCaptura(unidade);
    guardarFormatoDaUnidade(unidade, &formato);
}

static NSData *alimentar(float amplitude, NSUInteger amostras, double hertz) {
    NSMutableData *dados = [NSMutableData dataWithLength:amostras * 2];
    int16_t *valores = (int16_t *)dados.mutableBytes;
    for (NSUInteger i = 0; i < amostras; i++)
        valores[i] = (int16_t)lround(amplitude * sin(2 * M_PI * hertz * (double)i / 48000.0));
    return dados;
}

static void anelPassaOsBytes(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 1, 16, NO, YES));
    NSMutableData *entrada = [NSMutableData dataWithLength:400];
    for (NSUInteger i = 0; i < 400; i++) ((uint8_t *)entrada.mutableBytes)[i] = (uint8_t)(i * 7);
    pcmDoMacParaUnidade(entrada.bytes, entrada.length);
    AudioBufferList *blocos = blocosDe(1, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 200, blocos);
    conferir(@"unidade: o PCM do Mac entra no bloco s16 na ordem", memcmp(blocos->mBuffers[0].mData, entrada.bytes, 400) == 0, YES);
    conferir(@"unidade: a troca conta", g_unidadeSubstituida == 1 && g_unidadeSilenciada == 0 && g_unidadeNaoTrocada == 0, YES);
    liberarBlocos(blocos);
}

static void anelDaAVolta(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 1, 16, NO, YES));
    NSMutableData *entrada = [NSMutableData dataWithLength:34000];
    for (NSUInteger i = 0; i < 34000; i++) ((uint8_t *)entrada.mutableBytes)[i] = (uint8_t)(i % 251);
    pcmDoMacParaUnidade(entrada.bytes, 20000);
    AudioBufferList *blocos = blocosDe(1, 20000, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 10000, blocos);
    conferir(@"unidade: o anel passa os 20000 primeiros", memcmp(blocos->mBuffers[0].mData, entrada.bytes, 20000) == 0, YES);
    pcmDoMacParaUnidade(entrada.bytes + 20000, 14000);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 7000, blocos);
    conferir(@"unidade: o anel dá a volta sem trocar a ordem", memcmp(blocos->mBuffers[0].mData, entrada.bytes + 20000, 14000) == 0, YES);
    liberarBlocos(blocos);
}

static void anelDescarta(void) {
    recomecar();
    uint8_t bloco[32768];
    memset(bloco, 1, sizeof(bloco));
    pcmDoMacParaUnidade(bloco, sizeof(bloco));
    pcmDoMacParaUnidade(bloco, 100);
    conferir(@"unidade: bloco que não cabe no anel cheio é descartado", g_unidadeDescartadas == 1, YES);
    pcmDoMacParaUnidade(bloco, sizeof(bloco) + 1);
    conferir(@"unidade: bloco maior que o anel é descartado", g_unidadeDescartadas == 2, YES);
}

static void reamostragemMantemOTom(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(44100, 1, 32, YES, YES));
    NSData *tom = alimentar(16000.0f, 4820, 1000.0);
    pcmDoMacParaUnidade(tom.bytes, tom.length);
    float pico = 0;
    NSUInteger cruzes = 0;
    double anterior = 0;
    for (int vez = 0; vez < 10; vez++) {
        AudioBufferList *blocos = blocosDe(1, 441 * 4, 0xEE);
        unidadeRenderHook(unidadeA, NULL, NULL, 1, 441, blocos);
        float *valores = blocos->mBuffers[0].mData;
        for (NSUInteger i = 0; i < 441; i++) {
            if (fabs(valores[i]) > pico) pico = fabs(valores[i]);
            if (i && ((anterior <= 0 && valores[i] > 0) || (anterior >= 0 && valores[i] < 0))) cruzes++;
            anterior = valores[i];
        }
        liberarBlocos(blocos);
    }
    conferir(@"unidade: o tom reamostrado para 44,1 kHz perto de 1 kHz", cruzes >= 190 && cruzes <= 210, YES);
    conferir(@"unidade: o pico do tom reamostrado fica perto da amplitude", pico > 0.45 && pico < 0.53, YES);
    conferir(@"unidade: dez trocas em dez chamadas", g_unidadeSubstituida == 10 && g_unidadeSilenciada == 0, YES);
}

static void semDadoSaiSilencio(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 1, 32, YES, YES));
    AudioBufferList *blocos = blocosDe(1, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    float *valores = blocos->mBuffers[0].mData;
    BOOL tudoZerado = YES;
    for (NSUInteger i = 0; i < 100; i++) tudoZerado = tudoZerado && valores[i] == 0;
    conferir(@"unidade: sem PCM o bloco sai zerado", tudoZerado, YES);
    conferir(@"unidade: o silêncio conta e a troca também", g_unidadeSilenciada == 1 && g_unidadeSubstituida == 1, YES);
    liberarBlocos(blocos);
}

static void limparRecomeca(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 1, 16, NO, YES));
    NSData *tom = alimentar(16000.0f, 1000, 1000.0);
    pcmDoMacParaUnidade(tom.bytes, tom.length);
    limparUnidade();
    AudioBufferList *blocos = blocosDe(1, 200, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    conferir(@"unidade: limpar o anel devolve silêncio", g_unidadeSilenciada == 1 && g_unidadeSubstituida == 1, YES);
    liberarBlocos(blocos);
}

static void naoTrocaSemConhecimento(void) {
    recomecar();
    registrarUnidadeDeCaptura(unidadeA);
    AudioBufferList *blocos = blocosDe(1, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    conferir(@"unidade: unidade de captura sem formato não troca", g_unidadeNaoTrocada == 1 && g_unidadeSubstituida == 0, YES);
    conferir(@"unidade: o bloco segue com o que o render deixou", ((uint8_t *)blocos->mBuffers[0].mData)[0] == 0xEE, YES);
    liberarBlocos(blocos);
    recomecar();
    AudioBufferList *sozinha = blocosDe(1, 400, 0xEE);
    unidadeRenderHook((AudioUnit)0x9999, NULL, NULL, 1, 100, sozinha);
    conferir(@"unidade: unidade fora da lista não troca", g_unidadeNaoTrocada == 1, YES);
    liberarBlocos(sozinha);
}

static void naoTrocaFormatoEstranho(NSString *nome, AudioStreamBasicDescription formato) {
    recomecar();
    prepararCaptura(unidadeA, formato);
    AudioBufferList *blocos = blocosDe(1, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    conferir(nome, g_unidadeNaoTrocada == 1 && g_unidadeSubstituida == 0, YES);
    liberarBlocos(blocos);
}

static void formatosQueNaoServem(void) {
    naoTrocaFormatoEstranho(@"unidade: 24 bits não troca", descricaoDe(48000, 1, 24, NO, YES));
    naoTrocaFormatoEstranho(@"unidade: 3 canais não trocam", descricaoDe(48000, 3, 32, YES, YES));
    AudioStreamBasicDescription semTaxa = descricaoDe(0, 1, 16, NO, YES);
    semTaxa.mFormatID = 'ulaw';
    naoTrocaFormatoEstranho(@"unidade: formato que não é PCM não troca", semTaxa);
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 1, 16, NO, YES));
    AudioBufferList *grandes = blocosDe(1, 16384 * 2 * 4, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 16385, grandes);
    conferir(@"unidade: bloco maior que o máximo não troca", g_unidadeNaoTrocada == 1, YES);
    liberarBlocos(grandes);
}

static void foraDoBarramentoOuSemInjecao(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 1, 16, NO, YES));
    AudioBufferList *blocos = blocosDe(1, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 0, 100, blocos);
    conferir(@"unidade: barramento de saída não conta troca", g_unidadeSubstituida == 0 && g_unidadeNaoTrocada == 0, YES);
    g_audioInjection = NO;
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    conferir(@"unidade: injeção de som desligada não troca", g_unidadeSubstituida == 0 && g_unidadeNaoTrocada == 0, YES);
    g_audioInjection = YES;
    concessao(NO);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    conferir(@"unidade: concessão vencida não troca", g_unidadeSubstituida == 0 && g_unidadeNaoTrocada == 0, YES);
    liberarBlocos(blocos);
}

static void formatosDeSaida(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 2, 32, YES, NO));
    NSData *tom = alimentar(16384.0f, 400, 1000.0);
    pcmDoMacParaUnidade(tom.bytes, tom.length);
    AudioBufferList *separados = blocosDe(2, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, separados);
    float *esquerdo = separados->mBuffers[0].mData;
    float *direito = separados->mBuffers[1].mData;
    conferir(@"unidade: estéreo não entrelaçado põe a mesma amostra nos dois blocos",
        fabs(esquerdo[12] - 0.5) < 0.001 && fabs(direito[12] - 0.5) < 0.001, YES);
    liberarBlocos(separados);
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(48000, 2, 32, YES, YES));
    pcmDoMacParaUnidade(tom.bytes, tom.length);
    AudioBufferList *entrelacado = blocosDe(1, 800, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, entrelacado);
    float *pares = entrelacado->mBuffers[0].mData;
    conferir(@"unidade: estéreo entrelaçado repete a amostra no canal do lado",
        fabs(pares[24] - 0.5) < 0.001 && fabs(pares[25] - 0.5) < 0.001, YES);
    liberarBlocos(entrelacado);
}

static void propriedadeGuardaOFormato(void) {
    recomecar();
    registrarUnidadeDeCaptura(unidadeA);
    AudioStreamBasicDescription formato = descricaoDe(44100, 1, 32, YES, YES);
    OSStatus status = unidadeSetPropertyHook(unidadeA, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 1, &formato, sizeof(formato));
    conferir(@"unidade: a propriedade aceita e devolve o status do original", status == 0, YES);
    NSData *tom = alimentar(16000.0f, 4800, 1000.0);
    pcmDoMacParaUnidade(tom.bytes, tom.length);
    AudioBufferList *blocos = blocosDe(1, 441 * 4, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 441, blocos);
    conferir(@"unidade: o formato guardado pela propriedade serve à troca", g_unidadeSubstituida == 1, YES);
    liberarBlocos(blocos);
    recomecar();
    registrarUnidadeDeCaptura(unidadeA);
    g_originalAudioUnitSetProperty = setPropertyComErro;
    status = unidadeSetPropertyHook(unidadeA, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 1, &formato, sizeof(formato));
    conferir(@"unidade: o erro do original passa e o formato não fica guardado", status == 7 && g_unidadeSubstituida == 0, YES);
}

static void descricaoDeCaptura(void) {
    AudioComponentDescription remota;
    memset(&remota, 0, sizeof(remota));
    remota.componentType = kAudioUnitType_Output;
    remota.componentSubType = 'rioc';
    conferir(@"unidade: a RemoteIO é de captura", descricaoEhDeCaptura(&remota), YES);
    remota.componentSubType = 'vpio';
    conferir(@"unidade: a VoiceProcessingIO é de captura", descricaoEhDeCaptura(&remota), YES);
    remota.componentSubType = 'auxa';
    conferir(@"unidade: unidade de efeito não é de captura", descricaoEhDeCaptura(&remota), NO);
    remota.componentType = 'augn';
    conferir(@"unidade: unidade de gerador não é de captura", descricaoEhDeCaptura(&remota), NO);
    conferir(@"unidade: descrição nula não é de captura", descricaoEhDeCaptura(NULL), NO);
}

static void disposeEsquece(void) {
    recomecar();
    registrarUnidadeDeCaptura(unidadeA);
    AudioStreamBasicDescription formato = descricaoDe(48000, 1, 16, NO, YES);
    guardarFormatoDaUnidade(unidadeA, &formato);
    unidadeDisposeHook(unidadeA);
    AudioBufferList *blocos = blocosDe(1, 400, 0xEE);
    unidadeRenderHook(unidadeA, NULL, NULL, 1, 100, blocos);
    conferir(@"unidade: a unidade disposta sai da lista e não troca", g_unidadeNaoTrocada == 1 && g_unidadeSubstituida == 0, YES);
    liberarBlocos(blocos);
}

static void statusDaUnidade(void) {
    recomecar();
    prepararCaptura(unidadeA, descricaoDe(44100, 1, 32, YES, YES));
    saveStatusDaUnidade();
    NSData *dados = [NSData dataWithContentsOfFile:@"/var/tmp/obs-graph-bridge-unidade.json"];
    NSDictionary *status = [NSJSONSerialization JSONObjectWithData:dados options:0 error:nil];
    NSSet *chaves = [NSSet setWithArray:status.allKeys];
    NSSet *esperadas = [NSSet setWithObjects:@"pid", @"enabled", @"audioInjection", @"unidadesDeCaptura",
        @"taxaDoAlvo", @"canaisDoAlvo", @"flutuante", @"unidadeReplaced", @"unidadeSilenced",
        @"unidadeUnreplaced", @"unidadeDropped", @"audioPcmFetchFailures", nil];
    conferir(@"unidade: o status grava o JSON com as 12 chaves", [chaves isEqualToSet:esperadas], YES);
    conferir(@"unidade: o status traz a taxa e a moeda da concessão", [status[@"taxaDoAlvo"] isEqual:@(44100)] && [status[@"enabled"] isEqual:@YES] && [status[@"flutuante"] isEqual:@YES], YES);
}

int main(void) {
    @autoreleasepool {
        anelPassaOsBytes();
        anelDaAVolta();
        anelDescarta();
        reamostragemMantemOTom();
        semDadoSaiSilencio();
        limparRecomeca();
        naoTrocaSemConhecimento();
        formatosQueNaoServem();
        foraDoBarramentoOuSemInjecao();
        formatosDeSaida();
        propriedadeGuardaOFormato();
        descricaoDeCaptura();
        disposeEsquece();
        statusDaUnidade();
    }
    printf(falhas ? "UNIDADE: %d FALHAS\n" : "UNIDADE: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
