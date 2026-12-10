#import "Ponte.h"
#include <math.h>
#include <sys/sysctl.h>

NSString *g_identificadorDoAparelho;
static NSMutableDictionary<NSString *, NSDictionary *> *g_moldesDoSensor;
static NSMutableDictionary<NSString *, NSNumber *> *g_instantesDosMoldes;
static const CFAbsoluteTime kIntervaloEntreMoldes = 1.0;

typedef struct {
    double distanciaFocal;
    double numeroF;
} LenteDoAparelho;

typedef struct {
    double tempo;
    int iso;
    double brilho;
} ExposicaoDaCena;

typedef struct {
    double minimo;
    double maximo;
} Faixa;

typedef struct {
    double brilho;
    double abertura;
} AlvoDeExposicao;

static const Faixa kFaixaDoIso = {20.0, 2000.0};
static const Faixa kFaixaDoTempo = {1.0 / 8000.0, 1.0 / 30.0};
static const Faixa kFaixaDoBrilho = {1.0, 8.0};
static const Faixa kFaixaDaLuminancia = {0.0, 1.0};

static double limitarNaFaixa(double valor, Faixa faixa) {
    return fmin(fmax(valor, faixa.minimo), faixa.maximo);
}

static double valorDeSensibilidade(double iso) {
    return log2(iso / 3.125);
}

static double valorDeTempoParaOAlvo(AlvoDeExposicao alvo) {
    Faixa faixa = {-log2(kFaixaDoTempo.maximo), -log2(kFaixaDoTempo.minimo)};
    return limitarNaFaixa(alvo.brilho + valorDeSensibilidade(kFaixaDoIso.minimo) - alvo.abertura, faixa);
}

static double valorDeSensibilidadeParaOAlvo(AlvoDeExposicao alvo, double tempo) {
    Faixa faixa = {valorDeSensibilidade(kFaixaDoIso.minimo), valorDeSensibilidade(kFaixaDoIso.maximo)};
    return limitarNaFaixa(alvo.abertura + tempo - alvo.brilho, faixa);
}

static double brilhoDaLuminancia(double luminancia) {
    double fracao = limitarNaFaixa(luminancia, kFaixaDaLuminancia);
    return kFaixaDoBrilho.minimo + (kFaixaDoBrilho.maximo - kFaixaDoBrilho.minimo) * fracao;
}

static ExposicaoDaCena exposicaoDaCena(double luminancia, double numeroF) {
    AlvoDeExposicao alvo = {brilhoDaLuminancia(luminancia), 2.0 * log2(numeroF)};
    double tempo = valorDeTempoParaOAlvo(alvo);
    int iso = (int)lround(3.125 * pow(2.0, valorDeSensibilidadeParaOAlvo(alvo, tempo)));
    return (ExposicaoDaCena){pow(2.0, -tempo), iso, alvo.abertura + tempo - valorDeSensibilidade(iso)};
}

static BOOL ehOitoPlus(NSString *aparelho) {
    return [@[@"iPhone10,2", @"iPhone10,5"] containsObject:aparelho ?: @""];
}

static BOOL portaDaTeleobjetiva(NSString *porta) {
    return [@[@"PortTypeBackTelephoto", @"PortTypeBackAuxiliary"] containsObject:porta ?: @""];
}

static LenteDoAparelho lenteDoOitoPlus(NSString *porta) {
    if (portaEhFrontal(porta)) return (LenteDoAparelho){2.87, 2.2};
    if (portaDaTeleobjetiva(porta)) return (LenteDoAparelho){6.6, 2.8};
    return (LenteDoAparelho){3.99, 1.8};
}

static NSDictionary *chavesDaLente(LenteDoAparelho lente) {
    return @{@"Fnumber":@(lente.numeroF), @"FocalLength":@(lente.distanciaFocal)};
}

static NSDictionary *chavesDaExposicao(ExposicaoDaCena exposicao) {
    return @{@"ExposureTime":@(exposicao.tempo), @"ISOSpeedRating":@(exposicao.iso),
             @"BrightnessValue":@(exposicao.brilho)};
}

static BOOL valorDeMolde(id valor) {
    for (Class tipo in @[[NSNumber class], [NSString class], [NSData class]])
        if ([valor isKindOfClass:tipo]) return YES;
    return NO;
}

static NSDictionary *escalaresDoMolde(NSDictionary *metadados) {
    NSMutableDictionary *molde = [NSMutableDictionary dictionaryWithCapacity:metadados.count];
    [metadados enumerateKeysAndObjectsUsingBlock:^(id chave, id valor, BOOL *parar) {
        if (valorDeMolde(valor)) molde[chave] = valor;
    }];
    return molde;
}

static NSString *portaDoSensor(NSDictionary *metadados) {
    id porta = metadados[@"PortType"];
    return [porta isKindOfClass:[NSString class]] && [porta hasPrefix:@"PortType"] ? porta : nil;
}

static BOOL metadadosDeExposicaoReal(NSDictionary *metadados) {
    if (![metadados isKindOfClass:[NSDictionary class]]) return NO;
    return [metadados[@"ExposureTime"] isKindOfClass:[NSNumber class]] && [metadados[@"Fnumber"] isKindOfClass:[NSNumber class]];
}

static NSDictionary *metadadosDoSensor(id no, CMSampleBufferRef amostra) {
    if (!amostra || !g_physicalClass) return nil;
    if (![no isKindOfClass:g_physicalClass]) return nil;
    NSDictionary *metadados = (__bridge NSDictionary *)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
    return metadadosDeExposicaoReal(metadados) ? metadados : nil;
}

static BOOL moldeVencido(NSString *porta, CFAbsoluteTime agora) {
    NSNumber *instante = g_instantesDosMoldes[porta];
    return !instante || agora - instante.doubleValue >= kIntervaloEntreMoldes;
}

static void prepararMoldes(void) {
    if (g_moldesDoSensor) return;
    g_moldesDoSensor = [NSMutableDictionary new];
    g_instantesDosMoldes = [NSMutableDictionary new];
}

void guardarMoldeDoSensor(id no, CMSampleBufferRef amostra) {
    NSDictionary *metadados = metadadosDoSensor(no, amostra);
    NSString *porta = portaDoSensor(metadados);
    if (!porta) return;
    CFAbsoluteTime agora = CFAbsoluteTimeGetCurrent();
    [g_lock lock];
    prepararMoldes();
    if (moldeVencido(porta, agora)) {
        g_moldesDoSensor[porta] = escalaresDoMolde(metadados);
        g_instantesDosMoldes[porta] = @(agora);
    }
    [g_lock unlock];
}

void esquecerMoldesDoSensor(void) {
    [g_lock lock];
    g_moldesDoSensor = nil;
    g_instantesDosMoldes = nil;
    [g_lock unlock];
}

static NSDictionary *moldeDaPorta(NSString *porta) {
    [g_lock lock];
    NSDictionary *molde = g_moldesDoSensor[[porta length] ? porta : portaDaCameraOuTraseira(nil)];
    [g_lock unlock];
    return molde;
}

static NSDictionary *metadadosPeloMolde(NSDictionary *molde, double luminancia) {
    NSMutableDictionary *metadados = [molde mutableCopy];
    [metadados addEntriesFromDictionary:chavesDaExposicao(exposicaoDaCena(luminancia, [molde[@"Fnumber"] doubleValue]))];
    return metadados;
}

static NSDictionary *metadadosPelaTabela(CenaDaFoto cena) {
    if (!ehOitoPlus(cena.aparelho)) return @{};
    LenteDoAparelho lente = lenteDoOitoPlus(cena.porta);
    NSMutableDictionary *metadados = [chavesDaLente(lente) mutableCopy];
    [metadados addEntriesFromDictionary:chavesDaExposicao(exposicaoDaCena(cena.luminancia, lente.numeroF))];
    return metadados;
}

NSDictionary *metadadosDaFoto(NSDictionary *base, CenaDaFoto cena) {
    NSDictionary *molde = moldeDaPorta(cena.porta);
    NSMutableDictionary *metadados = [(molde ? metadadosPeloMolde(molde, cena.luminancia) : metadadosPelaTabela(cena)) mutableCopy];
    [metadados addEntriesFromDictionary:base ?: @{}];
    return metadados;
}

void anexarMetadadosDaFoto(CMSampleBufferRef foto, id configuracoes, NSString *camera, CGImageRef imagem) {
    CenaDaFoto cena = {portaDaLenteDoPedido(configuracoes, camera), luminanciaMediaDaImagem(imagem), identificadorDoAparelho()};
    NSDictionary *base = (__bridge NSDictionary *)CMGetAttachment(foto, CFSTR("MetadataDictionary"), NULL);
    CMSetAttachment(foto, CFSTR("MetadataDictionary"), (__bridge CFTypeRef)[metadadosDaFoto(base, cena) mutableCopy],
                    kCMAttachmentMode_ShouldPropagate);
}

NSString *portaDaLenteDoPedido(id configuracoes, NSString *camera) {
    id fluxos = getObject(configuracoes, "captureStreamSettings");
    id primeiro = [fluxos isKindOfClass:[NSArray class]] ? [fluxos firstObject] : nil;
    id porta = getObject(primeiro, "portType");
    return [porta isKindOfClass:[NSString class]] && [porta length] ? porta : camera;
}

double luminanciaMediaDaImagem(CGImageRef imagem) {
    if (!imagem) return 0.5;
    uint8_t pixels[64] = {0};
    CGColorSpaceRef cinza = CGColorSpaceCreateDeviceGray();
    CGContextRef contexto = CGBitmapContextCreate(pixels, 8, 8, 8, 8, cinza, (CGBitmapInfo)kCGImageAlphaNone);
    CGColorSpaceRelease(cinza);
    if (!contexto) return 0.5;
    CGContextSetInterpolationQuality(contexto, kCGInterpolationMedium);
    CGContextDrawImage(contexto, CGRectMake(0, 0, 8, 8), imagem);
    CGContextRelease(contexto);
    double soma = 0;
    for (int i = 0; i < 64; i++) soma += pixels[i];
    return soma / (64.0 * 255.0);
}

NSString *identificadorDoAparelho(void) {
    static NSString *real;
    static dispatch_once_t uma;
    dispatch_once(&uma, ^{
        char texto[64] = {0};
        size_t tamanho = sizeof(texto);
        real = sysctlbyname("hw.machine", texto, &tamanho, NULL, 0) == 0 ? @(texto) : @"";
    });
    return g_identificadorDoAparelho ?: real;
}
