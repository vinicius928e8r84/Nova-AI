#import "sc_palco.h"
#import <CoreFoundation/CoreFoundation.h>

typedef struct __SCPreferences *SCPreferencesRef;

static NSDictionary *servicos_do_sistema;
static NSDictionary *servicos_gravados;
static RespostasDoSistema respostas_do_sistema;
static NSMutableArray<NSString *> *chamadas;

void sc_preparar(NSDictionary *servicos, RespostasDoSistema respostas) {
    servicos_do_sistema = servicos;
    servicos_gravados = nil;
    respostas_do_sistema = respostas;
    chamadas = [NSMutableArray array];
}

NSDictionary *sc_servicos_gravados(void) { return servicos_gravados; }

NSArray<NSString *> *sc_chamadas_feitas(void) { return chamadas; }

SCPreferencesRef SCPreferencesCreate(CFAllocatorRef allocator, CFStringRef name, CFStringRef prefsID) {
    [chamadas addObject:[NSString stringWithFormat:@"Create %@ %@", (__bridge NSString *)name, prefsID ? @"com-id" : @"sem-id"]];
    if (!respostas_do_sistema.cria) return NULL;
    return (SCPreferencesRef)CFArrayCreate(NULL, NULL, 0, &kCFTypeArrayCallBacks);
}

Boolean SCPreferencesLock(SCPreferencesRef prefs, Boolean wait) {
    [chamadas addObject:[NSString stringWithFormat:@"Lock espera=%d", wait]];
    return respostas_do_sistema.trava;
}

void SCPreferencesUnlock(SCPreferencesRef prefs) {
    [chamadas addObject:@"Unlock"];
}

CFPropertyListRef SCPreferencesGetValue(SCPreferencesRef prefs, CFStringRef key) {
    [chamadas addObject:[NSString stringWithFormat:@"GetValue %@", (__bridge NSString *)key]];
    return (__bridge CFPropertyListRef)servicos_do_sistema;
}

Boolean SCPreferencesSetValue(SCPreferencesRef prefs, CFStringRef key, CFPropertyListRef value) {
    [chamadas addObject:[NSString stringWithFormat:@"SetValue %@", (__bridge NSString *)key]];
    if (respostas_do_sistema.grava) servicos_gravados = [(__bridge NSDictionary *)value copy];
    return respostas_do_sistema.grava;
}

Boolean SCPreferencesCommitChanges(SCPreferencesRef prefs) {
    [chamadas addObject:@"CommitChanges"];
    return respostas_do_sistema.confirma;
}

Boolean SCPreferencesApplyChanges(SCPreferencesRef prefs) {
    [chamadas addObject:@"ApplyChanges"];
    return respostas_do_sistema.aplica;
}
