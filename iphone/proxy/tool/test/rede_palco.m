#import "ambiente_palco.h"
#import <objc/runtime.h>

@interface ProtocoloDoPalco : NSURLProtocol
@end

@implementation ProtocoloDoPalco

+ (BOOL)canInitWithRequest:(NSURLRequest *)request { return YES; }

+ (NSURLRequest *)canonicalRequestForRequest:(NSURLRequest *)request { return request; }

- (void)responderComTexto:(NSString *)texto {
    NSData *dados = [texto dataUsingEncoding:NSUTF8StringEncoding];
    NSHTTPURLResponse *resposta = [[NSHTTPURLResponse alloc] initWithURL:self.request.URL statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:nil];
    [self.client URLProtocol:self didReceiveResponse:resposta cacheStoragePolicy:NSURLCacheStorageNotAllowed];
    [self.client URLProtocol:self didLoadData:dados];
    [self.client URLProtocolDidFinishLoading:self];
}

- (void)startLoading {
    printf("[palco] GET %s\n", self.request.URL.absoluteString.UTF8String);
    if (ambiente_e("NOVA_IP", @"erro")) {
        NSError *erro = [NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorTimedOut userInfo:@{NSLocalizedDescriptionKey: @"o tempo acabou (palco)"}];
        [self.client URLProtocol:self didFailWithError:erro];
        return;
    }
    [self responderComTexto:do_ambiente("NOVA_IP")];
}

- (void)stopLoading {}

@end

typedef NSURLSession *(*CriarSessao)(id, SEL, NSURLSessionConfiguration *);

static NSString *proxies_da_configuracao(NSURLSessionConfiguration *configuracao) {
    NSDictionary *proxies = configuracao.connectionProxyDictionary;
    if (!proxies) return @"nil";
    return [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:proxies options:NSJSONWritingSortedKeys error:nil]
                                 encoding:NSUTF8StringEncoding];
}

__attribute__((constructor)) static void instalar_sessao_do_palco(void) {
    SEL seletor = @selector(sessionWithConfiguration:);
    Method metodo = class_getClassMethod([NSURLSession class], seletor);
    CriarSessao original = (CriarSessao)method_getImplementation(metodo);
    method_setImplementation(metodo, imp_implementationWithBlock(^NSURLSession *(id classe, NSURLSessionConfiguration *configuracao) {
        printf("[palco] sessao proxies=%s pedido=%.0f recurso=%.0f\n", proxies_da_configuracao(configuracao).UTF8String,
               configuracao.timeoutIntervalForRequest, configuracao.timeoutIntervalForResource);
        configuracao.protocolClasses = @[[ProtocoloDoPalco class]];
        return original(classe, seletor, configuracao);
    }));
}
