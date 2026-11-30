#import "ambiente_palco.h"

NSString *do_ambiente(NomeDeVariavel nome) {
    const char *valor = getenv(nome);
    return valor ? [NSString stringWithUTF8String:valor] : @"";
}

BOOL ambiente_e(NomeDeVariavel nome, NSString *esperado) {
    return [do_ambiente(nome) isEqualToString:esperado];
}
