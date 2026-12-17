#import <AuthenticationServices/AuthenticationServices.h>
#import <CommonCrypto/CommonDigest.h>
#import <WebKit/WebKit.h>

static NSString *const site = @"https://decentespresso.com";
typedef void (^Reply)(id, NSString *);

static NSString *base64URL(NSData *bytes) {
    NSString *value = [bytes base64EncodedStringWithOptions:0];
    value = [value stringByReplacingOccurrencesOfString:@"+" withString:@"-"];
    value = [value stringByReplacingOccurrencesOfString:@"/" withString:@"_"];
    return [value stringByReplacingOccurrencesOfString:@"=" withString:@""];
}

static NSString *form(NSDictionary *fields) {
    NSMutableArray *pairs = [NSMutableArray array];
    for (NSString *key in fields) {
        NSString *value = [fields[key] stringByAddingPercentEncodingWithAllowedCharacters:NSCharacterSet.alphanumericCharacterSet];
        [pairs addObject:[NSString stringWithFormat:@"%@=%@", key, value]];
    }
    return [pairs componentsJoinedByString:@"&"];
}

API_AVAILABLE(macos(11.0))
@interface DcampLogin : NSObject <WKScriptMessageHandlerWithReply, ASWebAuthenticationPresentationContextProviding, NSURLSessionTaskDelegate>
@property(nonatomic, weak) WKWebView *view;
@property(nonatomic, strong) ASWebAuthenticationSession *login;
@property(nonatomic, copy) NSString *token;
@end

@implementation DcampLogin
- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession *)session {
    return self.view.window;
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completion {
    completion(nil);
}

- (void)send:(NSMutableURLRequest *)request complete:(void (^)(NSData *, NSInteger))complete {
    NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.HTTPCookieStorage = nil;
    config.URLCredentialStorage = nil;
    config.URLCache = nil;
    NSURLSession *session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:NSOperationQueue.mainQueue];
    [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        complete(data, error ? 0 : [(NSHTTPURLResponse *)response statusCode]);
    }] resume];
    [session finishTasksAndInvalidate];
}

- (void)authorize:(Reply)reply {
    if (self.login || !self.view.window) return reply(nil, @"Sign-in unavailable");
    NSMutableData *bytes = [NSMutableData dataWithLength:32];
    if (SecRandomCopyBytes(kSecRandomDefault, bytes.length, bytes.mutableBytes)) return reply(nil, @"Sign-in unavailable");
    NSString *verifier = base64URL(bytes);
    unsigned char digest[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(verifier.UTF8String, (CC_LONG)verifier.length, digest);
    NSString *state = NSUUID.UUID.UUIDString;
    NSDictionary *client = @{@"client_id":@"dcamp-ios", @"redirect_uri":@"dcamp://auth"};
    NSMutableDictionary *params = client.mutableCopy;
    [params addEntriesFromDictionary:@{@"state":state, @"response_type":@"code", @"code_challenge_method":@"S256",
        @"code_challenge":base64URL([NSData dataWithBytes:digest length:sizeof(digest)])}];
    NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:@"%@/support/oauth2/authorize?%@", site, form(params)]];
    self.login = [[ASWebAuthenticationSession alloc] initWithURL:url callbackURLScheme:@"dcamp"
        completionHandler:^(NSURL *callback, NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            self.login = nil;
            if (error || !callback) return reply(@NO, nil);
            NSURLComponents *parts = [NSURLComponents componentsWithURL:callback resolvingAgainstBaseURL:NO];
            NSArray *items = parts.queryItems;
            parts.query = nil;
            NSString *code = nil;
            BOOL matched = NO;
            for (NSURLQueryItem *item in items) {
                if ([item.name isEqual:@"state"]) {
                    if (matched || ![item.value isEqual:state]) return reply(nil, @"Invalid callback");
                    matched = YES;
                } else if ([item.name isEqual:@"code"]) {
                    if (code || !item.value.length) return reply(nil, @"Invalid callback");
                    code = item.value;
                } else if ([item.name isEqual:@"error"]) return reply(nil, @"Sign-in failed");
            }
            if (!matched || !code || ![parts.string isEqual:client[@"redirect_uri"]]) return reply(nil, @"Invalid callback");
            NSMutableDictionary *fields = client.mutableCopy;
            [fields addEntriesFromDictionary:@{@"code":code, @"code_verifier":verifier,
                @"grant_type":@"authorization_code", @"device_id":NSUUID.UUID.UUIDString}];
            NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:
                [NSURL URLWithString:[site stringByAppendingString:@"/support/oauth2/token"]]];
            req.HTTPMethod = @"POST";
            req.HTTPBody = [form(fields) dataUsingEncoding:NSUTF8StringEncoding];
            [req setValue:@"application/x-www-form-urlencoded" forHTTPHeaderField:@"Content-Type"];
            [self send:req complete:^(NSData *data, NSInteger status) {
                id result = status == 200 && data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nullptr] : nil;
                id token = [result isKindOfClass:NSDictionary.class] ? result[@"access_token"] : nil;
                if (![token isKindOfClass:NSString.class] || ![token length]) return reply(nil, @"Sign-in failed");
                self.token = token;
                reply(@YES, nil);
            }];
        });
    }];
    self.login.presentationContextProvider = self;
    if (![self.login start]) { self.login = nil; reply(nil, @"Cannot open browser"); }
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message
 replyHandler:(Reply)reply {
    WKSecurityOrigin *source = message.frameInfo.securityOrigin;
    NSURL *url = self.view.URL;
    if (!message.frameInfo.mainFrame || ![source.protocol isEqual:@"https"] || ![source.host isEqual:@"decentespresso.com"] ||
        (source.port && source.port != 443) || ![url.absoluteString hasPrefix:@"https://decentespresso.com/dcamp/"])
        return reply(nil, @"Unavailable");
    if ([message.body isEqual:@"login"]) return [self authorize:reply];
    if (!self.token) return reply(nil, @"Signed out");
    if (![message.body isKindOfClass:NSDictionary.class]) return reply(nil, @"Invalid request");
    NSString *query = message.body[@"query"], *body = message.body[@"body"];
    if (![query isKindOfClass:NSString.class] || (body && ![body isKindOfClass:NSString.class]))
        return reply(nil, @"Invalid request");
    NSURLComponents *target = [NSURLComponents componentsWithString:[site stringByAppendingString:@"/support/dcamp/api.adp"]];
    if (query.length) {
        if ([query containsString:@"#"] || [query containsString:@"?"] || !query.stringByRemovingPercentEncoding)
            return reply(nil, @"Invalid query");
        target = [NSURLComponents componentsWithString:[target.string stringByAppendingFormat:@"?%@", query]];
    }
    if (!target.URL) return reply(nil, @"Invalid request");
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:target.URL];
    BOOL logout = [query isEqual:@"action=auth_logout"] && body;
    NSString *token = self.token;
    if (logout) {
        self.token = nil;
        req.URL = [NSURL URLWithString:[site stringByAppendingString:@"/support/dcamp/api.adp"]];
        body = @"action=token_revoke&client=native";
        req.timeoutInterval = 5;
    }
    if (body) {
        req.HTTPMethod = @"POST";
        req.HTTPBody = [body dataUsingEncoding:NSUTF8StringEncoding];
        [req setValue:@"application/x-www-form-urlencoded" forHTTPHeaderField:@"Content-Type"];
    }
    [req setValue:[@"Bearer " stringByAppendingString:token] forHTTPHeaderField:@"Authorization"];
    [self send:req complete:^(NSData *data, NSInteger status) {
        if (logout) return reply(@{@"status":@200, @"text":@"{\"ok\":true}"}, nil);
        if (self.token != token || !data || !status) return reply(nil, @"Request failed");
        NSString *text = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        if (!text || [text containsString:token]) return reply(nil, @"Invalid response");
        reply(@{@"status":@(status), @"text":text}, nil);
    }];
}
@end

extern "C" void dcamp_mac_login(void *ptr) {
    if (@available(macOS 11.0, *)) {
        WKWebView *view = (__bridge WKWebView *)ptr;
        DcampLogin *handler = [DcampLogin new];
        handler.view = view;
        [view.configuration.userContentController addScriptMessageHandlerWithReply:handler
            contentWorld:WKContentWorld.pageWorld name:@"dcampLogin"];
    }
}
