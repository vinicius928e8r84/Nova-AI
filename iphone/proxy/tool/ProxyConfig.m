#import "ProxyConfig.h"

static NSString *const kConfigPath = @"/var/jb/var/mobile/Library/Preferences/com.aquiles.novaproxy.json";

@implementation ProxyConfig

+ (NSString *)configPath { return kConfigPath; }

static BOOL SchemeSupported(NSString *s) {
    static NSSet *ok;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        ok = [NSSet setWithObjects:@"socks5", @"socks5h", @"socks4", @"socks4a", @"http", @"https", nil];
    });
    return [ok containsObject:s];
}

static NSString *SchemeForPort(int port) {
    switch (port) {
        case 1000:
        case 3128:
        case 8080:
        case 8888:
        case 8000:
            return @"http";
        case 1001:
            return @"https";
        default:
            return @"socks5";
    }
}

static NSArray<NSString *> *Match(NSString *pattern, NSString *s) {
    NSRegularExpression *re = [NSRegularExpression regularExpressionWithPattern:pattern options:0 error:nil];
    NSTextCheckingResult *m = [re firstMatchInString:s options:0 range:NSMakeRange(0, s.length)];
    if (!m || m.range.length != s.length) return nil;
    NSMutableArray *g = [NSMutableArray array];
    for (NSUInteger i = 1; i < m.numberOfRanges; i++) {
        NSRange r = [m rangeAtIndex:i];
        [g addObject:r.location == NSNotFound ? @"" : [s substringWithRange:r]];
    }
    return g;
}

#define PADRAO_HOST @"([A-Za-z0-9._-]{3,})"
#define PADRAO_USUARIO @"([^:@\\s]+)"

typedef struct {
    __unsafe_unretained NSString *formato;
    __unsafe_unretained NSString *primeiro;
    __unsafe_unretained NSString *segundo;
    int host;
    int porta;
    int usuario;
    int senha;
} FormatoDeProxy;

static const FormatoDeProxy kFormatos[] = {
    { @"%@:(\\d{1,5}):%@:(.+)", PADRAO_HOST, PADRAO_USUARIO, 0, 1, 2, 3 },
    { @"%@:(.*)@%@:(\\d{1,5})", PADRAO_USUARIO, PADRAO_HOST, 2, 3, 0, 1 },
    { @"%@:(\\d{1,5})@%@:(.+)", PADRAO_HOST, PADRAO_USUARIO, 0, 1, 2, 3 },
    { @"%@:(\\d{1,5})", PADRAO_HOST, PADRAO_USUARIO, 0, 1, -1, -1 },
};

static NSMutableArray<NSString *> *PartesDoFormato(FormatoDeProxy formato, NSArray<NSString *> *grupos) {
    NSMutableArray<NSString *> *partes = [NSMutableArray array];
    const int ordem[] = { formato.host, formato.porta, formato.usuario, formato.senha };
    for (size_t i = 0; i < sizeof(ordem) / sizeof(ordem[0]); i++) {
        [partes addObject:ordem[i] < 0 ? @"" : grupos[ordem[i]]];
    }
    return partes;
}

static NSArray<NSString *> *PartesDe(NSString *s) {
    for (size_t i = 0; i < sizeof(kFormatos) / sizeof(kFormatos[0]); i++) {
        NSString *padrao = [NSString stringWithFormat:kFormatos[i].formato, kFormatos[i].primeiro, kFormatos[i].segundo];
        NSArray<NSString *> *grupos = Match(padrao, s);
        if (grupos) return PartesDoFormato(kFormatos[i], grupos);
    }
    return nil;
}

static NSString *Aparado(NSString *s) {
    return [s stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
}

static BOOL EhAspas(unichar c) {
    switch (c) {
        case '"':
        case '\'':
        case '`':
            return YES;
        default:
            return NO;
    }
}

static BOOL EntreAspas(NSString *s) {
    if (s.length < 2) return NO;
    unichar inicio = [s characterAtIndex:0];
    unichar fim = [s characterAtIndex:s.length - 1];
    return inicio == fim && EhAspas(inicio);
}

static NSString *SemAspas(NSString *s) {
    return EntreAspas(s) ? Aparado([s substringWithRange:NSMakeRange(1, s.length - 2)]) : Aparado(s);
}

static NSString *SemBarrasNoFim(NSString *s) {
    while ([s hasSuffix:@"/"]) s = [s substringToIndex:s.length - 1];
    return [s substringToIndex:s.length];
}

static NSString *EsquemaDe(NSString *s) {
    NSRange sep = [s rangeOfString:@"://"];
    return sep.location == NSNotFound ? nil : [[s substringToIndex:sep.location] lowercaseString];
}

static NSString *SemEsquema(NSString *s) {
    NSRange sep = [s rangeOfString:@"://"];
    return [s substringFromIndex:sep.location == NSNotFound ? 0 : NSMaxRange(sep)];
}

static NSString *RecusaDoEsquema(NSString *scheme) {
    if (!scheme || SchemeSupported(scheme)) return nil;
    return [NSString stringWithFormat:@"esquema não suportado: %@ (use socks5, socks4, http ou https)", scheme];
}

static BOOL PortaForaDaFaixa(int port) {
    return port <= 0 || port > 65535;
}

static id Recusar(NSString **error, NSString *motivo) {
    if (error) *error = motivo;
    return nil;
}

+ (instancetype)parse:(NSString *)raw error:(NSString **)error {
    NSString *s = SemBarrasNoFim(SemAspas(Aparado(raw)));
    if (s.length == 0) return Recusar(error, @"proxy vazio");

    NSString *scheme = EsquemaDe(s);
    NSString *recusa = RecusaDoEsquema(scheme);
    if (recusa) return Recusar(error, recusa);

    NSArray<NSString *> *partes = PartesDe(SemEsquema(s));
    if (!partes) return Recusar(error, @"não achei host e porta nesta string: use "
                                       @"host:porta:usuario:senha, usuario:senha@host:porta, "
                                       @"host:porta@usuario:senha ou host:porta (a porta só tem números)");

    int port = [partes[1] intValue];
    if (PortaForaDaFaixa(port)) return Recusar(error, @"porta fora da faixa 1-65535");

    ProxyConfig *c = [ProxyConfig new];
    c.scheme = scheme ?: SchemeForPort(port);
    c.host = partes[0];
    c.port = port;
    c.user = partes[2];
    c.pass = partes[3];
    c.localPort = 8899;
    c.schemeGuessed = scheme == nil;
    return c;
}

static void PreencherEndereco(ProxyConfig *c, NSDictionary *j) {
    NSString *sch = [j[@"scheme"] isKindOfClass:[NSString class]] ? j[@"scheme"] : nil;
    c.scheme = (sch.length && SchemeSupported(sch)) ? sch : @"socks5";
    c.host = j[@"host"] ?: @"";
    c.port = [j[@"port"] intValue];
}

static void PreencherLogin(ProxyConfig *c, NSDictionary *j) {
    c.user = j[@"user"] ?: @"";
    c.pass = j[@"pass"] ?: @"";
    c.localPort = j[@"localPort"] ? [j[@"localPort"] intValue] : 8899;
}

+ (instancetype)load {
    NSData *d = [NSData dataWithContentsOfFile:kConfigPath];
    if (!d) return nil;
    NSDictionary *j = [NSJSONSerialization JSONObjectWithData:d options:0 error:nil];
    if (![j isKindOfClass:[NSDictionary class]]) return nil;
    ProxyConfig *c = [ProxyConfig new];
    PreencherEndereco(c, j);
    PreencherLogin(c, j);
    if (c.host.length == 0 || c.port <= 0) return nil;
    return c;
}

- (BOOL)save:(NSString **)error {
    NSDictionary *j = @{ @"scheme": self.scheme ?: @"socks5",
                         @"host": self.host ?: @"",
                         @"port": @(self.port),
                         @"user": self.user ?: @"",
                         @"pass": self.pass ?: @"",
                         @"localPort": @(self.localPort) };
    NSData *d = [NSJSONSerialization dataWithJSONObject:j options:0 error:nil];
    NSString *dir = [kConfigPath stringByDeletingLastPathComponent];
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    if (![d writeToFile:kConfigPath atomically:YES]) {
        if (error) *error = [NSString stringWithFormat:@"não consegui gravar %@", kConfigPath];
        return NO;
    }
    [[NSFileManager defaultManager] setAttributes:@{NSFilePosixPermissions: @0600}
                                     ofItemAtPath:kConfigPath error:nil];
    return YES;
}

@end
