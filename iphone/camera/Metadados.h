#pragma once
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#include <math.h>
#include <sys/sysctl.h>

extern NSString *g_identificadorDoAparelho;

typedef struct {
    NSString *modelo;
    double distanciaFocal;
    double numeroF;
    int equivalenteEm35mm;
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

static ExposicaoDaCena exposicaoDaCena(double luminancia, LenteDoAparelho lente) {
    AlvoDeExposicao alvo = {brilhoDaLuminancia(luminancia), 2.0 * log2(lente.numeroF)};
    double tempo = valorDeTempoParaOAlvo(alvo);
    int iso = (int)lround(3.125 * pow(2.0, valorDeSensibilidadeParaOAlvo(alvo, tempo)));
    return (ExposicaoDaCena){pow(2.0, -tempo), iso, alvo.abertura + tempo - valorDeSensibilidade(iso)};
}

static BOOL ehOitoPlus(NSString *aparelho) {
    return [@[@"iPhone10,2", @"iPhone10,5"] containsObject:aparelho ?: @""];
}

static LenteDoAparelho lenteDoOitoPlus(NSString *porta) {
    if ([porta isEqual:@"PortTypeFront"])
        return (LenteDoAparelho){@"iPhone 8 Plus front camera 2.87mm f/2.2", 2.87, 2.2, 32};
    if ([porta isEqual:@"PortTypeBackTelephoto"] || [porta isEqual:@"PortTypeBackAuxiliary"])
        return (LenteDoAparelho){@"iPhone 8 Plus back camera 6.6mm f/2.8", 6.6, 2.8, 56};
    return (LenteDoAparelho){@"iPhone 8 Plus back dual camera 3.99mm f/1.8", 3.99, 1.8, 28};
}

static NSDictionary *metadadosDeExposicao(NSString *aparelho, NSString *porta, double luminancia) {
    if (!ehOitoPlus(aparelho)) return @{};
    LenteDoAparelho lente = lenteDoOitoPlus(porta);
    ExposicaoDaCena exposicao = exposicaoDaCena(luminancia, lente);
    return @{
        @"ExposureTime": @(exposicao.tempo), @"ISOSpeedRating": @(exposicao.iso), @"BrightnessValue": @(exposicao.brilho),
        @"Fnumber": @(lente.numeroF), @"FocalLength": @(lente.distanciaFocal),
        @"FocalLengthIn35mmFilm": @(lente.equivalenteEm35mm), @"LensModel": lente.modelo, @"ExposureBiasValue": @0
    };
}

static double luminanciaMediaDaImagem(CGImageRef imagem) {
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

static NSString *portaDaPrimeiraSaida(id pedido) {
    id fluxos = getObject(pedido, "captureStreamSettings");
    id primeiro = [fluxos isKindOfClass:[NSArray class]] ? [fluxos firstObject] : nil;
    id porta = getObject(primeiro, "portType");
    return [porta isKindOfClass:[NSString class]] && [porta length] ? porta : nil;
}

static NSString *portaDaLenteEmUso(id pedido, NSString *portaDaFila) {
    return portaDaPrimeiraSaida(pedido) ?: portaDaFila ?: @"PortTypeBack";
}

static NSString *identificadorDoAparelhoReal(void) {
    char texto[64] = {0};
    size_t tamanho = sizeof(texto);
    if (sysctlbyname("hw.machine", texto, &tamanho, NULL, 0) != 0) return @"";
    return @(texto);
}
