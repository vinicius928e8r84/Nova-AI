#import <Foundation/Foundation.h>
#import "Ponte.h"
#include <math.h>

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

static int falhas = 0;

static void verificar(NSString *nome, BOOL ok) {
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (!ok) falhas++;
}

@interface SensorFalso : NSObject
@end

@implementation SensorFalso
@end

@interface FluxoDoPedido : NSObject
@property (nonatomic, copy) NSString *portType;
@end

@implementation FluxoDoPedido
@end

@interface PedidoComFluxos : NSObject
@property (nonatomic, strong) NSArray *captureStreamSettings;
@end

@implementation PedidoComFluxos
@end

static NSString *const kOitoPlus = @"iPhone10,2";

static NSDictionary *baseDaPonte(void) {
    return @{@"PortType":@"OBSBridgeStill", @"SynchronizedStreamsIsMaster":@YES};
}

static NSDictionary *fotoDe(NSString *aparelho, NSString *porta, double luminancia) {
    return metadadosDaFoto(baseDaPonte(), (CenaDaFoto){porta, luminancia, aparelho});
}

static BOOL quase(id valor, double esperado, double tolerancia) {
    return [valor isKindOfClass:[NSNumber class]] && fabs([valor doubleValue] - esperado) <= tolerancia;
}

static BOOL ehLente(NSDictionary *d, double distancia, double numeroF) {
    return quase(d[@"FocalLength"], distancia, 0.001) && quase(d[@"Fnumber"], numeroF, 0.001);
}

static void cenarioTabelaDeLentes(void) {
    NSDictionary *traseira = fotoDe(kOitoPlus, @"PortTypeBack", 0.5);
    NSSet *chaves = [NSSet setWithArray:@[@"PortType", @"SynchronizedStreamsIsMaster", @"ExposureTime", @"ISOSpeedRating",
        @"BrightnessValue", @"Fnumber", @"FocalLength"]];
    verificar(@"tabela: porta, mestre e só as cinco chaves que o aparelho já levou ao EXIF", [[NSSet setWithArray:traseira.allKeys] isEqual:chaves]);
    verificar(@"tabela: traseira 3,99 mm f/1,8", ehLente(traseira, 3.99, 1.8));
    verificar(@"tabela: a porta e o mestre da ponte ficam", [traseira[@"PortType"] isEqual:@"OBSBridgeStill"] && [traseira[@"SynchronizedStreamsIsMaster"] isEqual:@YES]);
    verificar(@"tabela: teleobjetiva no 2x, dupla 6,6 mm f/2,8", ehLente(fotoDe(kOitoPlus, @"PortTypeBackTelephoto", 0.5), 6.6, 2.8));
    verificar(@"tabela: porta auxiliar também é a teleobjetiva", ehLente(fotoDe(kOitoPlus, @"PortTypeBackAuxiliary", 0.5), 6.6, 2.8));
    verificar(@"tabela: frontal 2,87 mm f/2,2", ehLente(fotoDe(kOitoPlus, @"PortTypeFront", 0.5), 2.87, 2.2));
    verificar(@"tabela: porta desconhecida ou nula cai na traseira", ehLente(fotoDe(kOitoPlus, @"PortTypeOutra", 0.5), 3.99, 1.8) && ehLente(fotoDe(kOitoPlus, nil, 0.5), 3.99, 1.8));
    verificar(@"tabela: o 8 Plus de outra região (10,5) leva os mesmos dados", [fotoDe(@"iPhone10,5", @"PortTypeBack", 0.5) isEqual:traseira]);
}

static void cenarioAparelhoNaoMedido(void) {
    verificar(@"tabela: aparelho que a pesquisa não mediu fica só com porta e mestre", [fotoDe(@"iPhone10,1", @"PortTypeBack", 0.5) isEqual:baseDaPonte()] && [fotoDe(@"arm64", @"PortTypeBack", 0.5) isEqual:baseDaPonte()] && [fotoDe(nil, @"PortTypeBack", 0.5) isEqual:baseDaPonte()]);
    verificar(@"tabela: sem dicionário de base, sai só a tabela", ehLente(metadadosDaFoto(nil, (CenaDaFoto){@"PortTypeBack", 0.5, kOitoPlus}), 3.99, 1.8));
}

static void cenarioExposicaoEscrita(void) {
    NSDictionary *media = fotoDe(kOitoPlus, @"PortTypeBack", 0.5);
    verificar(@"exposição: cena média, ISO 20, 1/45 s, brilho 4,5", quase(media[@"ISOSpeedRating"], 20, 0) && quase(media[@"ExposureTime"], 1.0 / 45, 0.0005) && quase(media[@"BrightnessValue"], 4.5, 0.01));
    NSDictionary *escura = fotoDe(kOitoPlus, @"PortTypeBack", 0);
    verificar(@"exposição: cena escura, 1/30 s, ISO perto de 152, brilho 1", quase(escura[@"ExposureTime"], 1.0 / 30, 0.0001) && quase(escura[@"ISOSpeedRating"], 152, 2) && quase(escura[@"BrightnessValue"], 1, 0.05));
    NSDictionary *clara = fotoDe(kOitoPlus, @"PortTypeBack", 1);
    verificar(@"exposição: cena clara, ISO 20, perto de 1/506 s, brilho 8", quase(clara[@"ISOSpeedRating"], 20, 0) && quase(clara[@"ExposureTime"], 1.0 / 506, 0.00005) && quase(clara[@"BrightnessValue"], 8, 0.01));
    verificar(@"exposição: luminância fora de 0 a 1 é limitada", quase(fotoDe(kOitoPlus, @"PortTypeBack", 7)[@"BrightnessValue"], 8, 0.05) && quase(fotoDe(kOitoPlus, @"PortTypeBack", -3)[@"BrightnessValue"], 1, 0.05));
}

static BOOL fechaAConta(NSDictionary *d, double numeroF) {
    double tempo = [d[@"ExposureTime"] doubleValue], iso = [d[@"ISOSpeedRating"] doubleValue];
    double apex = 2 * log2(numeroF) - log2(tempo) - log2(iso / 3.125);
    return fabs([d[@"BrightnessValue"] doubleValue] - apex) < 0.001;
}

static BOOL dentroDosLimites(NSDictionary *d) {
    double tempo = [d[@"ExposureTime"] doubleValue], iso = [d[@"ISOSpeedRating"] doubleValue];
    BOOL tempoOk = tempo >= 1.0 / 8000 - 1e-9 && tempo <= 1.0 / 30 + 1e-9;
    return tempoOk && iso >= 20 && iso <= 2000;
}

static void cenarioExposicaoCoerente(void) {
    BOOL cresce = YES, noLimite = YES, apex = YES;
    double brilhoAntes = -100, isoAntes = 1e9;
    for (int passo = 0; passo <= 10; passo++) {
        NSDictionary *d = fotoDe(kOitoPlus, @"PortTypeFront", passo / 10.0);
        double brilho = [d[@"BrightnessValue"] doubleValue], iso = [d[@"ISOSpeedRating"] doubleValue];
        cresce = cresce && brilho > brilhoAntes && iso <= isoAntes;
        noLimite = noLimite && dentroDosLimites(d);
        apex = apex && fechaAConta(d, 2.2);
        brilhoAntes = brilho;
        isoAntes = iso;
    }
    verificar(@"exposição: do escuro ao claro, o brilho sobe e o ISO não sobe", cresce);
    verificar(@"exposição: tempo e ISO ficam nos limites do aparelho", noLimite);
    verificar(@"exposição: brilho = abertura + tempo - sensibilidade (APEX), com a abertura da lente em uso", apex);
}

static CMSampleBufferRef amostraDoSensor(NSDictionary *metadados) {
    CVPixelBufferRef pixels = NULL;
    CVPixelBufferCreate(NULL, 16, 16, kCVPixelFormatType_32BGRA, NULL, &pixels);
    CMVideoFormatDescriptionRef formato = NULL;
    CMVideoFormatDescriptionCreateForImageBuffer(NULL, pixels, &formato);
    CMSampleTimingInfo tempo = {CMTimeMake(1, 30), CMTimeMake(0, 30), kCMTimeInvalid};
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreateReadyWithImageBuffer(NULL, pixels, formato, &tempo, &amostra);
    if (metadados) CMSetAttachment(amostra, CFSTR("MetadataDictionary"), (__bridge CFTypeRef)metadados, kCMAttachmentMode_ShouldPropagate);
    CFRelease(formato);
    CVPixelBufferRelease(pixels);
    return amostra;
}

static NSDictionary *metadadosReais(NSString *porta, double numeroF) {
    return @{@"PortType":porta, @"ExposureTime":@(1.0 / 60), @"Fnumber":@(numeroF), @"FocalLength":@4.2,
             @"ISOSpeedRating":@400, @"BrightnessValue":@(-1.5), @"AEAverage":@41, @"AFStable":@YES, @"SensorID":@"sensor",
             @"AEMatrix":[NSData dataWithBytes:"\x01\x02" length:2], @"FacesArray":@[@1], @"RegiaoValida":@{@"X":@0}};
}

static void entregarAoSensor(id no, NSDictionary *metadados) {
    CMSampleBufferRef amostra = amostraDoSensor(metadados);
    guardarMoldeDoSensor(no, amostra);
    CFRelease(amostra);
}

static void cenarioMoldeDoSensor(void) {
    entregarAoSensor([SensorFalso new], metadadosReais(@"PortTypeBack", 2.4));
    NSDictionary *foto = fotoDe(@"arm64", @"PortTypeBack", 0.5);
    verificar(@"molde: as chaves escalares da amostra real do sensor saem na foto", [foto[@"AEAverage"] isEqual:@41] && [foto[@"AFStable"] isEqual:@YES] && [foto[@"SensorID"] isEqual:@"sensor"] && [foto[@"AEMatrix"] length] == 2);
    verificar(@"molde: listas e dicionários da amostra real ficam de fora", !foto[@"FacesArray"] && !foto[@"RegiaoValida"]);
    verificar(@"molde: a lente vem da amostra real, não da tabela", quase(foto[@"Fnumber"], 2.4, 0) && quase(foto[@"FocalLength"], 4.2, 0));
    verificar(@"molde: a exposição segue a cena e a abertura do molde, não a sala do sensor", quase(foto[@"ISOSpeedRating"], 24, 0) && quase(foto[@"ExposureTime"], 1.0 / 30, 0.0001) && quase(foto[@"BrightnessValue"], 4.5, 0.01) && fechaAConta(foto, 2.4));
    verificar(@"molde: a porta e o mestre da ponte ficam por cima", [foto[@"PortType"] isEqual:@"OBSBridgeStill"] && [foto[@"SynchronizedStreamsIsMaster"] isEqual:@YES]);
    verificar(@"molde: vale também no 8 Plus, no lugar da tabela", quase(fotoDe(kOitoPlus, @"PortTypeBack", 0.5)[@"Fnumber"], 2.4, 0));
    verificar(@"molde: porta nula ou vazia usa o da traseira", quase(fotoDe(kOitoPlus, nil, 0.5)[@"Fnumber"], 2.4, 0) && quase(fotoDe(kOitoPlus, @"", 0.5)[@"Fnumber"], 2.4, 0));
    verificar(@"molde: a teleobjetiva sem molde próprio segue a tabela", ehLente(fotoDe(kOitoPlus, @"PortTypeBackTelephoto", 0.5), 6.6, 2.8));
    verificar(@"molde: a frontal sem molde próprio segue a tabela", ehLente(fotoDe(kOitoPlus, @"PortTypeFront", 0.5), 2.87, 2.2));
    entregarAoSensor([SensorFalso new], metadadosReais(@"PortTypeFront", 2.2));
    verificar(@"molde: cada câmera tem o seu", quase(fotoDe(kOitoPlus, @"PortTypeFront", 0.5)[@"Fnumber"], 2.2, 0) && quase(fotoDe(kOitoPlus, @"PortTypeBack", 0.5)[@"Fnumber"], 2.4, 0));
}

static void cenarioMoldeRecusado(void) {
    entregarAoSensor([NSObject new], metadadosReais(@"PortTypeBack", 2.4));
    verificar(@"molde: amostra de nó que não é o sensor não vira molde", ehLente(fotoDe(kOitoPlus, @"PortTypeBack", 0.5), 3.99, 1.8));
    entregarAoSensor([SensorFalso new], metadadosReais(@"OBSBridgeStill", 2.4));
    verificar(@"molde: amostra da própria ponte não vira molde", ehLente(fotoDe(kOitoPlus, @"PortTypeBack", 0.5), 3.99, 1.8));
    entregarAoSensor([SensorFalso new], @{@"PortType":@"PortTypeBack", @"Fnumber":@2.4});
    verificar(@"molde: amostra sem tempo de exposição não vira molde", ehLente(fotoDe(kOitoPlus, @"PortTypeBack", 0.5), 3.99, 1.8));
    entregarAoSensor([SensorFalso new], nil);
    guardarMoldeDoSensor([SensorFalso new], NULL);
    verificar(@"molde: amostra sem dicionário ou nula não vira molde", [fotoDe(@"arm64", @"PortTypeBack", 0.5) isEqual:baseDaPonte()]);
}

static void cenarioMoldeRenovado(void) {
    entregarAoSensor([SensorFalso new], metadadosReais(@"PortTypeBack", 2.4));
    entregarAoSensor([SensorFalso new], metadadosReais(@"PortTypeBack", 1.6));
    verificar(@"molde: a amostra seguinte, antes de 1 s, não troca o molde", quase(fotoDe(kOitoPlus, @"PortTypeBack", 0.5)[@"Fnumber"], 2.4, 0));
    usleep(1100000);
    entregarAoSensor([SensorFalso new], metadadosReais(@"PortTypeBack", 1.6));
    verificar(@"molde: passado 1 s, a amostra nova troca o molde", quase(fotoDe(kOitoPlus, @"PortTypeBack", 0.5)[@"Fnumber"], 1.6, 0));
    esquecerMoldesDoSensor();
    verificar(@"molde: esquecido, volta a tabela", ehLente(fotoDe(kOitoPlus, @"PortTypeBack", 0.5), 3.99, 1.8));
}

static CGImageRef imagemDaCor(CGFloat cinza) {
    CGColorSpaceRef espaco = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef contexto = CGBitmapContextCreate(NULL, 40, 30, 8, 0, espaco, (CGBitmapInfo)kCGImageAlphaNoneSkipLast);
    CGColorSpaceRelease(espaco);
    CGContextSetRGBFillColor(contexto, cinza, cinza, cinza, 1);
    CGContextFillRect(contexto, CGRectMake(0, 0, 40, 30));
    CGImageRef imagem = CGBitmapContextCreateImage(contexto);
    CGContextRelease(contexto);
    return imagem;
}

static void cenarioLuminancia(void) {
    CGImageRef preta = imagemDaCor(0), branca = imagemDaCor(1);
    verificar(@"luminância: preto perto de 0, branco perto de 1", luminanciaMediaDaImagem(preta) < 0.05 && luminanciaMediaDaImagem(branca) > 0.95);
    verificar(@"luminância: sem imagem, meio-termo 0,5", luminanciaMediaDaImagem(NULL) == 0.5);
    CGImageRelease(preta);
    CGImageRelease(branca);
}

static PedidoComFluxos *pedidoComPorta(NSString *porta) {
    FluxoDoPedido *fluxo = [FluxoDoPedido new];
    fluxo.portType = porta;
    PedidoComFluxos *pedido = [PedidoComFluxos new];
    pedido.captureStreamSettings = @[fluxo];
    return pedido;
}

static void cenarioPortaDaLente(void) {
    verificar(@"lente do pedido: a porta do primeiro fluxo manda", [portaDaLenteDoPedido(pedidoComPorta(@"PortTypeBackTelephoto"), @"PortTypeBack") isEqual:@"PortTypeBackTelephoto"]);
    verificar(@"lente do pedido: sem pedido, a câmera do contexto", [portaDaLenteDoPedido(nil, @"PortTypeFront") isEqual:@"PortTypeFront"]);
    verificar(@"lente do pedido: fluxo sem porta, a câmera do contexto", [portaDaLenteDoPedido(pedidoComPorta(@""), @"PortTypeFront") isEqual:@"PortTypeFront"] && [portaDaLenteDoPedido(@{@"foto":@1}, @"PortTypeBack") isEqual:@"PortTypeBack"]);
}

static void cenarioAparelho(void) {
    g_identificadorDoAparelho = nil;
    NSString *real = identificadorDoAparelho();
    verificar(@"aparelho: sem troca, o identificador do sistema", real.length > 0);
    g_identificadorDoAparelho = kOitoPlus;
    verificar(@"aparelho: a troca do teste vale", [identificadorDoAparelho() isEqual:kOitoPlus]);
    g_identificadorDoAparelho = nil;
    verificar(@"aparelho: sem troca de novo, volta ao do sistema", [identificadorDoAparelho() isEqual:real]);
}

int main(void) {
    @autoreleasepool {
        g_lock = [NSRecursiveLock new];
        g_physicalClass = [SensorFalso class];
        void (*cenarios[])(void) = {cenarioTabelaDeLentes, cenarioAparelhoNaoMedido, cenarioExposicaoEscrita,
            cenarioExposicaoCoerente, cenarioMoldeRecusado, cenarioMoldeDoSensor, cenarioMoldeRenovado,
            cenarioLuminancia, cenarioPortaDaLente, cenarioAparelho};
        for (size_t i = 0; i < sizeof(cenarios) / sizeof(cenarios[0]); i++) {
            esquecerMoldesDoSensor();
            cenarios[i]();
        }
    }
    printf(falhas ? "METADADOS: %d FALHAS\n" : "METADADOS: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
