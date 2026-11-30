#import "SysProxy.h"
#import <CoreFoundation/CoreFoundation.h>

typedef struct __SCPreferences *SCPreferencesRef;
extern SCPreferencesRef SCPreferencesCreate(CFAllocatorRef allocator, CFStringRef name, CFStringRef prefsID);
extern Boolean SCPreferencesLock(SCPreferencesRef prefs, Boolean wait);
extern void SCPreferencesUnlock(SCPreferencesRef prefs);
extern CFPropertyListRef SCPreferencesGetValue(SCPreferencesRef prefs, CFStringRef key);
extern Boolean SCPreferencesSetValue(SCPreferencesRef prefs, CFStringRef key, CFPropertyListRef value);
extern Boolean SCPreferencesCommitChanges(SCPreferencesRef prefs);
extern Boolean SCPreferencesApplyChanges(SCPreferencesRef prefs);

static CFStringRef kNetworkServices = CFSTR("NetworkServices");

static BOOL isWifiService(NSDictionary *svc) {
    if (![svc isKindOfClass:[NSDictionary class]]) return NO;
    if ([svc[@"UserDefinedName"] isEqualToString:@"Wi-Fi"]) return YES;
    NSDictionary *iface = svc[@"Interface"];
    if ([iface[@"Type"] isEqualToString:@"IEEE80211"]) return YES;
    if ([iface[@"Hardware"] isEqualToString:@"AirPort"]) return YES;
    if ([iface[@"UserDefinedName"] isEqualToString:@"Wi-Fi"]) return YES;
    return NO;
}

static NSMutableDictionary *wifiServices(SCPreferencesRef prefs, BOOL mutableCopy) {
    NSDictionary *services = (__bridge NSDictionary *)SCPreferencesGetValue(prefs, kNetworkServices);
    if (![services isKindOfClass:[NSDictionary class]]) return nil;
    if (!mutableCopy) return services.mutableCopy;
    NSData *data = [NSPropertyListSerialization dataWithPropertyList:services
                                                              format:NSPropertyListBinaryFormat_v1_0
                                                             options:0 error:nil];
    return [NSPropertyListSerialization propertyListWithData:data
                                                     options:NSPropertyListMutableContainersAndLeaves
                                                      format:NULL error:nil];
}

static NSString *FalhaDaGravacao(SCPreferencesRef prefs, NSMutableDictionary *services) {
    if (!SCPreferencesSetValue(prefs, kNetworkServices, (__bridge CFPropertyListRef)services)) return @"SCPreferencesSetValue falhou";
    if (!SCPreferencesCommitChanges(prefs)) return @"SCPreferencesCommitChanges falhou";
    if (!SCPreferencesApplyChanges(prefs)) return @"SCPreferencesApplyChanges falhou";
    return nil;
}

static BOOL commit(SCPreferencesRef prefs, NSMutableDictionary *services, NSString **error) {
    NSString *falha = FalhaDaGravacao(prefs, services);
    if (falha && error) *error = falha;
    return falha == nil;
}

typedef struct {
    __unsafe_unretained NSString *host;
    int porta;
} DestinoLocal;

typedef void (*EdicaoDoServico)(NSMutableDictionary *svc, DestinoLocal destino);

typedef struct {
    SCPreferencesRef prefs;
    BOOL travada;
} SessaoDePreferencias;

typedef enum {
    GravacaoSemWifi,
    GravacaoFalhou,
    GravacaoFeita,
} ResultadoDaGravacao;

static SCPreferencesRef criar_preferencias(void) {
    return SCPreferencesCreate(NULL, CFSTR("com.aquiles.novaproxy"), NULL);
}

static BOOL abrir_sessao(SessaoDePreferencias *sessao, NSString **error) {
    sessao->prefs = criar_preferencias();
    if (!sessao->prefs) {
        if (error) *error = @"SCPreferencesCreate falhou";
        return NO;
    }
    sessao->travada = SCPreferencesLock(sessao->prefs, true);
    return YES;
}

static void fechar_sessao(SessaoDePreferencias sessao) {
    if (sessao.travada) SCPreferencesUnlock(sessao.prefs);
    CFRelease(sessao.prefs);
}

static void ligar_proxies(NSMutableDictionary *svc, DestinoLocal destino) {
    NSMutableDictionary *proxies = svc[@"Proxies"];
    if (![proxies isKindOfClass:[NSMutableDictionary class]]) {
        proxies = [NSMutableDictionary dictionary];
        svc[@"Proxies"] = proxies;
    }
    proxies[@"HTTPEnable"] = @1;
    proxies[@"HTTPProxy"] = destino.host;
    proxies[@"HTTPPort"] = @(destino.porta);
    proxies[@"HTTPSEnable"] = @1;
    proxies[@"HTTPSProxy"] = destino.host;
    proxies[@"HTTPSPort"] = @(destino.porta);
    [proxies removeObjectForKey:@"SOCKSEnable"];
    [proxies removeObjectForKey:@"SOCKSProxy"];
    [proxies removeObjectForKey:@"SOCKSPort"];
    if (!proxies[@"ExceptionsList"]) {
        proxies[@"ExceptionsList"] = @[@"*.local", @"169.254/16"];
    }
}

static void desligar_proxies(NSMutableDictionary *svc, DestinoLocal destino) {
    NSMutableDictionary *proxies = svc[@"Proxies"];
    if (![proxies isKindOfClass:[NSMutableDictionary class]]) return;
    for (NSString *k in @[@"HTTPEnable", @"HTTPProxy", @"HTTPPort", @"HTTPSEnable",
                          @"HTTPSProxy", @"HTTPSPort", @"SOCKSEnable", @"SOCKSProxy", @"SOCKSPort"]) {
        [proxies removeObjectForKey:k];
    }
}

static BOOL editar_servicos_wifi(NSMutableDictionary *services, EdicaoDoServico editar, DestinoLocal destino) {
    BOOL found = NO;
    for (NSString *key in services) {
        NSMutableDictionary *svc = services[key];
        if (!isWifiService(svc)) continue;
        found = YES;
        editar(svc, destino);
    }
    return found;
}

static ResultadoDaGravacao gravar_wifi(SessaoDePreferencias sessao, EdicaoDoServico editar, DestinoLocal destino, NSString **error) {
    NSMutableDictionary *services = wifiServices(sessao.prefs, YES);
    if (!services || !editar_servicos_wifi(services, editar, destino)) {
        if (error) *error = @"serviço Wi-Fi não encontrado no sistema";
        return GravacaoSemWifi;
    }
    return commit(sessao.prefs, services, error) ? GravacaoFeita : GravacaoFalhou;
}

static void avisar_que_o_lock_falhou(NSString **error) {
    if (error && *error) *error = [*error stringByAppendingString:@" (lock também falhou)"];
}

BOOL SysProxyApply(NSString *host, int port, NSString **error) {
    SessaoDePreferencias sessao;
    if (!abrir_sessao(&sessao, error)) return NO;
    ResultadoDaGravacao resultado = gravar_wifi(sessao, ligar_proxies, (DestinoLocal){ host, port }, error);
    if (resultado == GravacaoFalhou && !sessao.travada) avisar_que_o_lock_falhou(error);
    fechar_sessao(sessao);
    return resultado == GravacaoFeita;
}

BOOL SysProxyClear(NSString **error) {
    SessaoDePreferencias sessao;
    if (!abrir_sessao(&sessao, error)) return NO;
    ResultadoDaGravacao resultado = gravar_wifi(sessao, desligar_proxies, (DestinoLocal){ nil, 0 }, error);
    fechar_sessao(sessao);
    return resultado == GravacaoFeita;
}

NSDictionary *SysProxyCurrent(void) {
    SCPreferencesRef prefs = criar_preferencias();
    if (!prefs) return nil;
    NSMutableDictionary *services = wifiServices(prefs, NO);
    NSDictionary *result = nil;
    if (services) {
        for (NSString *key in services) {
            NSDictionary *svc = services[key];
            if (!isWifiService(svc)) continue;
            if ([svc[@"Proxies"] isKindOfClass:[NSDictionary class]]) result = svc[@"Proxies"];
        }
    }
    CFRelease(prefs);
    return result;
}
