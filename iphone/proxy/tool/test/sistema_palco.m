#import "ambiente_palco.h"
#import "../ProxyConfig.h"
#import "../SysProxy.h"
#import "../Forwarder.h"

typedef int Porta;

int run_forwarder(ProxyConfig *config) {
    printf("[palco] run_forwarder %s://%s:%d local=%d\n", config.scheme.UTF8String, config.host.UTF8String,
           config.port, config.localPort);
    return 7;
}

BOOL SysProxyApply(NSString *host, Porta port, NSString **error) {
    printf("[palco] SysProxyApply %s %d\n", host.UTF8String, port);
    if (!ambiente_e("NOVA_SISTEMA", @"recusa")) return YES;
    if (error) *error = @"o sistema recusou (palco)";
    return NO;
}

BOOL SysProxyClear(NSString **error) {
    printf("[palco] SysProxyClear\n");
    if (!ambiente_e("NOVA_SISTEMA", @"recusa")) return YES;
    if (error) *error = @"o sistema recusou limpar (palco)";
    return NO;
}

NSDictionary *SysProxyCurrent(void) {
    NSString *texto = do_ambiente("NOVA_PROXIES");
    if (!texto.length) return nil;
    return [NSJSONSerialization JSONObjectWithData:[texto dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
}
