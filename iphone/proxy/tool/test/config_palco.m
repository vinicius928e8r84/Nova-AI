#import "config_palco.h"
#import <objc/runtime.h>

NSMutableArray<NSString *> *caminhos_pedidos;

typedef NSData *(*LerArquivo)(id, SEL, NSString *);
typedef BOOL (*GravarArquivo)(id, SEL, NSString *, BOOL);
typedef BOOL (*CriarPasta)(id, SEL, NSString *, BOOL, NSDictionary *, NSError **);
typedef BOOL (*DefinirAtributos)(id, SEL, NSDictionary *, NSString *, NSError **);

static NSString *desviar(NSString *caminho) {
    const char *raiz = getenv("NOVA_RAIZ");
    if (!raiz || ![caminho hasPrefix:@"/var/jb/"]) return caminho;
    [caminhos_pedidos addObject:caminho];
    return [[NSString stringWithUTF8String:raiz] stringByAppendingString:caminho];
}

static void desviar_leitura(void) {
    Method metodo = class_getClassMethod([NSData class], @selector(dataWithContentsOfFile:));
    LerArquivo original = (LerArquivo)method_getImplementation(metodo);
    method_setImplementation(metodo, imp_implementationWithBlock(^NSData *(id classe, NSString *caminho) {
        return original(classe, @selector(dataWithContentsOfFile:), desviar(caminho));
    }));
}

static void desviar_gravacao(void) {
    Method metodo = class_getInstanceMethod([NSData class], @selector(writeToFile:atomically:));
    GravarArquivo original = (GravarArquivo)method_getImplementation(metodo);
    method_setImplementation(metodo, imp_implementationWithBlock(^BOOL(id dados, NSString *caminho, BOOL atomico) {
        return original(dados, @selector(writeToFile:atomically:), desviar(caminho), atomico);
    }));
}

static void desviar_pasta(void) {
    SEL seletor = @selector(createDirectoryAtPath:withIntermediateDirectories:attributes:error:);
    Method metodo = class_getInstanceMethod([NSFileManager class], seletor);
    CriarPasta original = (CriarPasta)method_getImplementation(metodo);
    method_setImplementation(metodo, imp_implementationWithBlock(^BOOL(id gerente, NSString *caminho, BOOL todas, NSDictionary *atributos, NSError **erro) {
        return original(gerente, seletor, desviar(caminho), todas, atributos, erro);
    }));
}

static void desviar_atributos(void) {
    SEL seletor = @selector(setAttributes:ofItemAtPath:error:);
    Method metodo = class_getInstanceMethod([NSFileManager class], seletor);
    DefinirAtributos original = (DefinirAtributos)method_getImplementation(metodo);
    method_setImplementation(metodo, imp_implementationWithBlock(^BOOL(id gerente, NSDictionary *atributos, NSString *caminho, NSError **erro) {
        return original(gerente, seletor, atributos, desviar(caminho), erro);
    }));
}

__attribute__((constructor)) static void instalar_desvio_de_caminhos(void) {
    caminhos_pedidos = [NSMutableArray array];
    desviar_leitura();
    desviar_gravacao();
    desviar_pasta();
    desviar_atributos();
}
