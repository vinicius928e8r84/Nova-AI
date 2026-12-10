#import "Ponte.h"

static NSString *const kControl = @"/var/tmp/obs-graph-bridge-control.json";
NSString *const kCameraApp = @"com.apple.camera";
NSSet<NSString *> *g_allowedAppIDs;
BOOL g_enabled;
BOOL g_previewOnly;
BOOL g_continuous;
BOOL g_directRecording;
BOOL g_videoInjection;
BOOL g_audioInjection;
BOOL g_photoPrepareBypass;
int g_frameRate = 5;
NSTimeInterval g_expires;
NSString *g_url;
NSString *g_socket;
NSString *g_remoteQueuePortType;

BOOL leaseValid(void) {
    return g_enabled && !g_faulted && (g_continuous || [[NSDate date] timeIntervalSince1970] < g_expires);
}

static BOOL isHexDigit(unichar c) {
    if (c >= '0' && c <= '9') return YES;
    return c >= 'a' && c <= 'f';
}

static BOOL isHexTokenPath(NSString *path) {
    const NSUInteger expected = 3 + 32 + 10;
    if (![path isKindOfClass:[NSString class]]) return NO;
    if (path.length != expected) return NO;
    if (![path hasPrefix:@"/s/"]) return NO;
    if (![path hasSuffix:@"/frame.jpg"]) return NO;
    for (NSUInteger i = 3; i < 35; i++) {
        if (!isHexDigit([path characterAtIndex:i])) return NO;
    }
    return YES;
}

BOOL appAllowed(id appID) {
    [g_lock lock];
    BOOL allowed = [appID isKindOfClass:[NSString class]] &&
        ([g_allowedAppIDs containsObject:appID] || [g_allowedAppIDs containsObject:@"*"]);
    [g_lock unlock];
    return allowed;
}

static NSString *stringValue(id value) {
    return [value isKindOfClass:[NSString class]] ? value : nil;
}

static BOOL flagIsSet(NSDictionary *config, NSString *key) {
    return [config[key] isEqual:@YES];
}

static NSDictionary *loadControlConfig(void) {
    NSData *data = [NSData dataWithContentsOfFile:kControl];
    if (data.length == 0 || data.length > 2048) return nil;
    id parsed = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    return [parsed isKindOfClass:[NSDictionary class]] ? parsed : nil;
}

static BOOL isUsableAppID(id item) {
    if (![item isKindOfClass:[NSString class]]) return NO;
    return [item length] > 0 && [item length] < 128;
}

static NSSet<NSString *> *usableAppIDs(NSArray *requested) {
    NSMutableSet<NSString *> *usable = [NSMutableSet set];
    for (id item in requested) {
        if (isUsableAppID(item)) [usable addObject:item];
    }
    return usable;
}

static NSSet<NSString *> *requestedAppIDs(NSDictionary *config) {
    NSArray *requested = [config[@"appIDs"] isKindOfClass:[NSArray class]] ? config[@"appIDs"] : nil;
    if (requested.count > 0 && requested.count <= 16) return usableAppIDs(requested);
    NSMutableSet<NSString *> *fallback = [NSMutableSet set];
    if ([config[@"appID"] isEqual:kCameraApp]) [fallback addObject:kCameraApp];
    return fallback;
}

static BOOL isLocalTcpUrl(NSURL *url) {
    NSInteger port = [url.port integerValue];
    if (![url.host isEqualToString:@"127.0.0.1"]) return NO;
    return port >= 1024 && port <= 65535;
}

static BOOL isHttpTokenUrl(NSURL *url) {
    if (![url.scheme isEqualToString:@"http"]) return NO;
    return isHexTokenPath(url.path);
}

static BOOL hasTransport(NSDictionary *config, NSURL *url) {
    return isCameraSocketPath(stringValue(config[@"socket"])) || isLocalTcpUrl(url);
}

static BOOL expiryAllowed(id expiry, BOOL continuous) {
    if (![expiry isKindOfClass:[NSNumber class]]) return NO;
    if (continuous) return YES;
    NSTimeInterval now = [[NSDate date] timeIntervalSince1970];
    return [expiry doubleValue] > now && [expiry doubleValue] <= now + 120;
}

static BOOL isGrantValid(NSDictionary *config) {
    NSString *address = stringValue(config[@"url"]);
    NSURL *url = address ? [NSURL URLWithString:address] : nil;
    if (![config[@"mode"] isEqual:@"inject"]) return NO;
    if (requestedAppIDs(config).count == 0) return NO;
    if (!isHttpTokenUrl(url)) return NO;
    if (!hasTransport(config, url)) return NO;
    return expiryAllowed(config[@"expiresAt"], flagIsSet(config, @"continuous"));
}

static void clearPendingPhotos(void) {
    for (OBSBridgeContext *ctx in g_contexts.allValues) {
        ctx.pendingPhotoSettings = nil;
        ctx.pendingPhotoStream = nil;
    }
}

static void applyInjectionOptions(NSDictionary *grant) {
    g_directRecording = flagIsSet(grant, @"directRecording");
    g_videoInjection = flagIsSet(grant, @"videoInjection");
    g_audioInjection = flagIsSet(grant, @"audioInjection");
    if (!g_audioInjection) {
        [g_audioPackets removeAllObjects];
        g_audioSequence = 0;
        limparFilaDePcm();
        limparUnidade();
    }
    g_photoPrepareBypass = flagIsSet(grant, @"photoPrepareBypass");
    if (!g_photoPrepareBypass) clearPendingPhotos();
}

static int frameRateOf(NSDictionary *config) {
    id rate = config[@"frameRate"];
    return [rate isKindOfClass:[NSNumber class]] ? MAX(1, MIN(30, [rate intValue])) : 5;
}

static NSString *remotePortTypeOf(NSDictionary *grant) {
    if (!grant) return nil;
    NSString *override = stringValue(grant[@"remoteQueuePortType"]);
    BOOL usable = override.length > 0 && override.length <= 64;
    return usable ? override : @"PortTypeBack";
}

static NSString *grantedSocket(NSDictionary *grant) {
    NSString *socketPath = stringValue(grant[@"socket"]);
    return isCameraSocketPath(socketPath) ? [socketPath copy] : nil;
}

void readControl(void) {
    NSDictionary *config = loadControlConfig();
    NSDictionary *grant = isGrantValid(config) ? config : nil;
    [g_lock lock];
    g_enabled = grant != nil;
    g_allowedAppIDs = [requestedAppIDs(grant) copy];
    g_continuous = flagIsSet(grant, @"continuous");
    applyInjectionOptions(grant);
    g_frameRate = frameRateOf(config);
    g_previewOnly = flagIsSet(grant, @"previewOnly");
    g_remoteQueuePortType = remotePortTypeOf(grant);
    g_expires = [grant[@"expiresAt"] doubleValue];
    g_url = [stringValue(grant[@"url"]) copy];
    g_socket = grantedSocket(grant);
    [g_lock unlock];
}
