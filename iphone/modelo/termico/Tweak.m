#import "Controle.h"
#import "Decisao.h"
#import <objc/runtime.h>
#import <stdatomic.h>
#import <substrate.h>

static NSInteger (*original_thermalState)(id, SEL);
static _Atomic long ultimaMarcaRegistrada = -1;

static void RegistrarSeMudou(NSInteger real, NSInteger devolvido, int erro) {
    long marca = (long)devolvido * 10000 + (long)real * 1000 + erro;
    if (atomic_exchange(&ultimaMarcaRegistrada, marca) == marca) return;
    NSLog(@"NovaThermal: %@ lê estado %ld (real %ld, erro ao ler o controle %d)", [NSBundle mainBundle].bundleIdentifier, (long)devolvido, (long)real, erro);
}

static NSInteger ganchoThermalState(id instancia, SEL seletor) {
    NSInteger estadoReal = original_thermalState(instancia, seletor);
    NSTimeInterval idade = 0;
    int erro = 0;
    NSData *conteudo = LerControleTermico(&idade, &erro);
    NSInteger devolvido = EstadoTermicoParaOApp(conteudo, idade, estadoReal);
    RegistrarSeMudou(estadoReal, devolvido, erro);
    return devolvido;
}

__attribute__((constructor)) static void IniciarNovaThermal(void) {
    @autoreleasepool {
        Class processo = objc_getClass("NSProcessInfo");
        if (!processo) return;
        MSHookMessageEx(processo, @selector(thermalState), (IMP)ganchoThermalState, (IMP *)&original_thermalState);
    }
}
