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

#define PADRAO_HOST "([A-Za-z0-9._-]{3,})"
#define PADRAO_USUARIO "([^:@\\s]+)"
#define PADRAO_PORTA "(\\d{1,5})"

static NSDictionary<NSString *, NSString *> *HostPortaUsuarioSenha(NSArray<NSString *> *g) {
    return @{ @"host": g[0], @"porta": g[1], @"usuario": g[2], @"senha": g[3] };
}

static NSDictionary<NSString *, NSString *> *UsuarioSenhaHostPorta(NSArray<NSString *> *g) {
    return @{ @"usuario": g[0], @"senha": g[1], @"host": g[2], @"porta": g[3] };
}

static NSDictionary<NSString *, NSString *> *SoHostPorta(NSArray<NSString *> *g) {
    return @{ @"host": g[0], @"porta": g[1], @"usuario": @"", @"senha": @"" };
}

typedef struct {
    __unsafe_unretained NSString *padrao;
    NSDictionary<NSString *, NSString *> *(*partes)(NSArray<NSString *> *);
} FormatoDeProxy;

static const FormatoDeProxy kFormatos[] = {
    { @PADRAO_HOST ":" PADRAO_PORTA ":" PADRAO_USUARIO ":(.+)", HostPortaUsuarioSenha },
    { @PADRAO_USUARIO ":(.*)@" PADRAO_HOST ":" PADRAO_PORTA, UsuarioSenhaHostPorta },
    { @PADRAO_HOST ":" PADRAO_PORTA "@" PADRAO_USUARIO ":(.+)", HostPortaUsuarioSenha },
    { @PADRAO_HOST ":" PADRAO_PORTA, SoHostPorta },
};

static NSDictionary<NSString *, NSString *> *PartesDe(NSString *s) {
    for (size_t i = 0; i < sizeof(kFormatos) / sizeof(kFormatos[0]); i++) {
        NSArray<NSString *> *grupos = Match(kFormatos[i].padrao, s);
        if (grupos) return kFormatos[i].partes(grupos);
    }
    return nil;
}

static NSString *Aparado(NSString *s) {
    return [s stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
}

static BOOL EntreAspas(NSString *s) {
    if (s.length < 2) return NO;
    unichar inicio = [s characterAtIndex:0];
    unichar fim = [s characterAtIndex:s.length - 1];
    return inicio == fim && [@"\"'`" rangeOfString:[NSString stringWithCharacters:&inicio length:1]].location != NSNotFound;
}

static NSString *SemAspas(NSString *s) {
    if (!EntreAspas(s)) return s;
    return Aparado([s substringWithRange:NSMakeRange(1, s.length - 2)]);
}

static NSString *SemBarrasNoFim(NSString *s) {
    while ([s hasSuffix:@"/"]) s = [s substringToIndex:s.length - 1];
    return s;
}

static NSString *EsquemaDe(NSString *s) {
    NSRange sep = [s rangeOfString:@"://"];
    return sep.location == NSNotFound ? nil : [[s substringToIndex:sep.location] lowercaseString];
}

static NSString *SemEsquema(NSString *s) {
    NSRange sep = [s rangeOfString:@"://"];
    return sep.location == NSNotFound ? s : [s substringFromIndex:NSMaxRange(sep)];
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

    NSDictionary<NSString *, NSString *> *partes = PartesDe(SemEsquema(s));
    if (!partes) return Recusar(error, @"não achei host e porta nesta string: use "
                                       @"host:porta:usuario:senha, usuario:senha@host:porta, "
                                       @"host:porta@usuario:senha ou host:porta (a porta só tem números)");

    int port = [partes[@"porta"] intValue];
    if (PortaForaDaFaixa(port)) return Recusar(error, @"porta fora da faixa 1-65535");

    ProxyConfig *c = [ProxyConfig new];
    c.scheme = scheme ?: SchemeForPort(port);
    c.host = partes[@"host"];
    c.port = port;
    c.user = partes[@"usuario"];
    c.pass = partes[@"senha"];
    c.localPort = 8899;
    c.schemeGuessed = scheme == nil;
    return c;
}

static NSDictionary *ConfigSalva(void) {
    NSData *d = [NSData dataWithContentsOfFile:kConfigPath];
    if (!d) return nil;
    NSDictionary *j = [NSJSONSerialization JSONObjectWithData:d options:0 error:nil];
    return [j isKindOfClass:[NSDictionary class]] ? j : nil;
}

static NSString *EsquemaSalvo(id valor) {
    NSString *sch = [valor isKindOfClass:[NSString class]] ? valor : nil;
    return (sch.length && SchemeSupported(sch)) ? sch : @"socks5";
}

static NSString *TextoSalvo(NSDictionary *j, NSString *chave) {
    return j[chave] ?: @"";
}

+ (instancetype)load {
    NSDictionary *j = ConfigSalva();
    if (!j) return nil;
    ProxyConfig *c = [ProxyConfig new];
    c.scheme = EsquemaSalvo(j[@"scheme"]);
    c.host = TextoSalvo(j, @"host");
    c.port = [j[@"port"] intValue];
    c.user = TextoSalvo(j, @"user");
    c.pass = TextoSalvo(j, @"pass");
    c.localPort = j[@"localPort"] ? [j[@"localPort"] intValue] : 8899;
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
