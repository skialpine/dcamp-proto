#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

// A suspended WKWebView can come back without a document. Even the normal
// draft-aware pull action needs a responsive WebContent process to run.
@interface DcampRefresh : UIRefreshControl
@property(nonatomic, weak) WKWebView *webView;
@property(nonatomic, copy) NSString *pullScript;
@property(nonatomic) NSUInteger attempt;
@end

@implementation DcampRefresh
- (void)resume:(NSNotification *)notification {
    if (self.webView.window) [self checkPage:NO];
}

- (void)pull {
    [self checkPage:YES];
}

- (void)checkPage:(BOOL)pull {
    NSUInteger attempt = ++self.attempt;
    __weak DcampRefresh *weakSelf = self;
    // Don't disturb a live editor, login page, or a navigation in progress.
    NSString *probe = @"!!document.body?.firstElementChild || !!document.body?.textContent.trim()";
    NSString *script = pull
        ? [NSString stringWithFormat:@"(() => { if (!(%@)) return false; %@ return true; })()", probe, self.pullScript]
        : probe;
    [self.webView evaluateJavaScript:script completionHandler:^(id result, NSError *error) {
        DcampRefresh *control = weakSelf;
        if (attempt != control.attempt) return;
        ++control.attempt;
        [control endRefreshing];
        if (error || ![result boolValue]) {
            if (!pull && control.webView.loading) return;
            [control offerRecovery:error ? @"script failed" : @"empty document"];
        }
    }];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 8 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        DcampRefresh *control = weakSelf;
        if (attempt != control.attempt) return;
        ++control.attempt;
        [control endRefreshing];
        [control offerRecovery:@"page unresponsive"];
    });
}

- (void)offerRecovery:(NSString *)reason {
    UIViewController *host = self.webView.window.rootViewController;
    if (!host || host.presentedViewController ||
        UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;
    NSLog(@"dcamp recovery: %@", reason);
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"Reopen dcamp?"
        message:@"The page isn’t responding. Reopening may discard unsaved changes."
        preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"Keep waiting" style:UIAlertActionStyleCancel handler:nil]];
    __weak WKWebView *view = self.webView;
    [alert addAction:[UIAlertAction actionWithTitle:@"Reopen" style:UIAlertActionStyleDefault
        handler:^(UIAlertAction *action) {
            // Use the bundled offline/reconnect screen even if WebKit lost its URL.
            [view loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"tauri://localhost/index.html"]]];
        }]];
    [host presentViewController:alert animated:YES completion:nil];
}
@end

extern "C" void dcamp_install_refresh(void *platformView, NSString *script) {
    WKWebView *view = (__bridge WKWebView *)platformView;
    DcampRefresh *control = [DcampRefresh new];
    control.webView = view;
    control.pullScript = script;
    [control addTarget:control action:@selector(pull) forControlEvents:UIControlEventValueChanged];
    [NSNotificationCenter.defaultCenter addObserver:control selector:@selector(resume:)
        name:UIApplicationDidBecomeActiveNotification object:nil];
    // Wry disables bouncing on iOS. UIKit needs overscroll to trigger refresh.
    view.scrollView.bounces = YES;
    view.scrollView.alwaysBounceVertical = YES;
    view.scrollView.refreshControl = control;
}
