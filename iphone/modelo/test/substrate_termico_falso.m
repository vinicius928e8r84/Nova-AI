#import "substrate.h"

static IMP ganchoInstalado;
static unsigned long totalDeGanchos;
static NSInteger estadoRealDoRoteiro;
static SEL seletorGanchado;
static const char *classeGanchada;

static NSInteger originalFalso(id instancia, SEL seletor) {
    return estadoRealDoRoteiro;
}

void MSHookFunction(void *alvo, void *gancho, void **original) {
}

void MSHookMessageEx(Class classe, SEL seletor, IMP gancho, IMP *original) {
    ganchoInstalado = gancho;
    seletorGanchado = seletor;
    classeGanchada = class_getName(classe);
    totalDeGanchos++;
    *original = (IMP)originalFalso;
}

void DefinirEstadoReal(NSInteger estado) {
    estadoRealDoRoteiro = estado;
}

IMP GanchoDoThermalState(void) {
    return ganchoInstalado;
}

unsigned long TotalDeGanchosInstalados(void) {
    return totalDeGanchos;
}

const char *NomeDoSeletorGanchado(void) {
    return sel_getName(seletorGanchado);
}

const char *NomeDaClasseGanchada(void) {
    return classeGanchada;
}
