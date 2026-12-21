import type { MessageDictionary } from "../types";

export const authEn = {
  // AuthShell
  "auth.shell.homeAria": "WebBuilder home",
  "auth.shell.overviewAria": "WebBuilder overview",
  "auth.shell.liveBadge": "Live",
  "auth.shell.previewCta": "Start building →",
  "auth.shell.badgeOidc": "OIDC + PKCE",
  "auth.shell.badgeExport": "Live React export",
  "auth.shell.badgeNoLocalStorage": "No localStorage tokens",
  "auth.shell.footerHome": "Home",
  "auth.shell.footerHelp": "Help",
  "auth.shell.securedBy": "Secured by Zitadel OIDC",

  // AuthShell mode copy
  "auth.shell.signin.kicker": "Editor access",
  "auth.shell.signin.headlinePrefix": "Back to the",
  "auth.shell.signin.headlineAccent": "canvas.",
  "auth.shell.signin.subtitle":
    "Design visually with your team, keep every file live, and ship clean React with zero lock-in.",
  "auth.shell.signup.kicker": "Free workspace",
  "auth.shell.signup.headlinePrefix": "One file.",
  "auth.shell.signup.headlineAccent": "Live.",
  "auth.shell.signup.subtitle":
    "Create an account in seconds with Google or email — start editing and exporting React right away.",
  "auth.shell.forgot.kicker": "Account recovery",
  "auth.shell.forgot.headlinePrefix": "Reset your",
  "auth.shell.forgot.headlineAccent": "key.",
  "auth.shell.forgot.subtitle":
    "Enter your email and we'll send a recovery link to set a new password.",
  "auth.shell.reset.kicker": "Account recovery",
  "auth.shell.reset.headlinePrefix": "Pick a new",
  "auth.shell.reset.headlineAccent": "password.",
  "auth.shell.reset.subtitle":
    "Choose a strong password to secure your WebBuilder workspace.",
  "auth.shell.verify.kicker": "Email confirmation",
  "auth.shell.verify.headlinePrefix": "Almost",
  "auth.shell.verify.headlineAccent": "inside.",
  "auth.shell.verify.subtitle":
    "Confirming your email protects your account and lets you safely link Google later.",
  "auth.shell.mfa.kicker": "Extra protection",
  "auth.shell.mfa.headlinePrefix": "Quick",
  "auth.shell.mfa.headlineAccent": "check.",
  "auth.shell.mfa.subtitle":
    "Verify with your authenticator app before opening your workspace.",

  // AuthPage tabs & common
  "auth.tabs.aria": "Account mode",
  "auth.tabs.signIn": "Sign in",
  "auth.tabs.createAccount": "Create account",
  "auth.error.codePrefix": "code:",
  "auth.password.show": "Show password",
  "auth.password.hide": "Hide password",
  "auth.password.ruleLen": "8+ chars",
  "auth.password.ruleCase": "Upper & lower",
  "auth.password.ruleNum": "Number",
  "auth.password.ruleSym": "Symbol",
  "auth.otp.digitAria": "Digit {{index}}",

  // AuthPage notices
  "auth.notice.verified": "Email verified. You can sign in now.",
  "auth.notice.resetSuccess": "Password updated. Sign in with your new password.",
  "auth.notice.codeSent": "We sent a verification code to {{email}}.",
  "auth.notice.resetLinkSent":
    "If an account matches that email, a reset link is on its way.",
  "auth.notice.codeResent": "A fresh verification code has been sent.",

  // AuthPage errors
  "auth.error.identity_conflict.title": "Account already linked",
  "auth.error.identity_conflict.message":
    "This email is already tied to another sign-in method. Sign in with your original method or link Google in your account settings.",
  "auth.error.email_unverified.title": "Verify your email first",
  "auth.error.email_unverified.message":
    "Your email address must be verified before it can be linked to an existing WebBuilder account.",
  "auth.error.email_required.title": "Email address required",
  "auth.error.email_required.message":
    "Your identity provider did not share an email address for this account.",
  "auth.error.email_exists.title": "Account already exists",
  "auth.error.email_exists.message":
    "An account with this email already exists. Try signing in instead.",
  "auth.error.invalid_credentials.title": "Invalid email or password",
  "auth.error.invalid_credentials.message":
    "Check your email and password and try again.",
  "auth.error.invalid_password.title": "Password doesn't meet requirements",
  "auth.error.invalid_password.message":
    "Use 8–69 characters with uppercase, lowercase, a number, and a symbol.",
  "auth.error.invalid_code.title": "Invalid or expired code",
  "auth.error.invalid_code.message": "Request a new code and try again.",
  "auth.error.mfa_failed.title": "Verification failed",
  "auth.error.mfa_failed.message":
    "The 6-digit authenticator code was rejected or your session expired.",
  "auth.error.oauth_error.title": "Sign-in cancelled",
  "auth.error.oauth_error.message":
    "External sign-in was cancelled or denied. No changes were made.",
  "auth.error.invalid_callback.title": "Incomplete sign-in",
  "auth.error.invalid_callback.message":
    "The sign-in callback was incomplete. Please try again.",
  "auth.error.invalid_state.title": "Session expired",
  "auth.error.invalid_state.message":
    "Your sign-in session expired before completion. Please try again.",
  "auth.error.login_unavailable.title": "Sign-in temporarily unavailable",
  "auth.error.login_unavailable.message":
    "Authentication could not be reached right now. Please try again shortly.",
  "auth.error.auth_failed.title": "Could not complete sign-in",
  "auth.error.auth_failed.message":
    "Something went wrong during authentication. Please try again.",

  // AuthPage Sign In
  "auth.signin.title": "Welcome back",
  "auth.signin.subtitle": "Sign in to open your projects and live editor.",
  "auth.signin.google": "Continue with Google",
  "auth.signin.orEmail": "or email",
  "auth.signin.emailLabel": "Email",
  "auth.signin.emailPlaceholder": "you@studio.com",
  "auth.signin.passwordLabel": "Password",
  "auth.signin.passwordPlaceholder": "Enter your password",
  "auth.signin.forgotPassword": "Forgot password?",
  "auth.signin.submit": "Sign in",
  "auth.signin.continueWithEmail": "Continue with email",

  // AuthPage Sign Up
  "auth.signup.title": "Create your account",
  "auth.signup.subtitle": "Start building visually and export clean React.",
  "auth.signup.google": "Sign up with Google",
  "auth.signup.orEmail": "or create with email",
  "auth.signup.firstNameLabel": "First name",
  "auth.signup.firstNamePlaceholder": "Minh",
  "auth.signup.lastNameLabel": "Last name",
  "auth.signup.lastNamePlaceholder": "Nguyen",
  "auth.signup.emailLabel": "Work email",
  "auth.signup.emailPlaceholder": "you@studio.com",
  "auth.signup.passwordLabel": "Password",
  "auth.signup.passwordPlaceholder": "At least 8 characters",
  "auth.signup.submit": "Create account",
  "auth.signup.continueWithEmail": "Continue with email",

  // AuthPage Forgot
  "auth.forgot.title": "Reset your password",
  "auth.forgot.subtitle":
    "Enter the email tied to your account and we'll send a reset link.",
  "auth.forgot.subtitleSent":
    "Check your email for a reset link or enter the code manually.",
  "auth.forgot.emailLabel": "Email",
  "auth.forgot.emailPlaceholder": "you@studio.com",
  "auth.forgot.submit": "Send reset link",
  "auth.forgot.back": "Back to sign in",

  // AuthPage Reset
  "auth.reset.title": "Choose a new password",
  "auth.reset.subtitle":
    "Enter a strong password to finish resetting your account.",
  "auth.reset.codeLabel": "Reset code",
  "auth.reset.passwordLabel": "New password",
  "auth.reset.submit": "Update password",

  // AuthPage Verify
  "auth.verify.title": "Check your inbox",
  "auth.verify.subtitle": "Enter the verification code sent to your email address.",
  "auth.verify.otpAria": "Email verification code",
  "auth.verify.submit": "Verify email",
  "auth.verify.resend": "Resend code",
  "auth.verify.back": "Back to sign in",

  // AuthPage MFA
  "auth.mfa.title": "Two-factor check",
  "auth.mfa.subtitle":
    "Enter the 6-digit code from your authenticator app to finish signing in.",
  "auth.mfa.otpAria": "Authenticator code",
  "auth.mfa.submit": "Continue to dashboard",
  "auth.mfa.differentAccount": "Use a different account",

  // Landing Header
  "landing.header.homeAria": "WebBuilder home",
  "landing.header.navAria": "Primary",
  "landing.header.navHowItWorks": "How it works",
  "landing.header.navExport": "Export",
  "landing.header.navPricing": "Pricing",
  "landing.header.dashboard": "Dashboard",
  "landing.header.signIn": "Sign in",
  "landing.header.startFree": "Start free",
  "landing.header.openMenu": "Open menu",
  "landing.header.closeMenu": "Close menu",

  // Landing Hero
  "landing.hero.line1": "Build it together.",
  "landing.hero.line2Prefix": "Ship it as ",
  "landing.hero.line2Accent": "React.",
  "landing.hero.cursorDrag": "drag me",
  "landing.hero.cursorHeading": "h1 · Heading",
  "landing.hero.subtitle":
    "A visual editor where designers and developers work in one file, live, and export it as React.",
  "landing.hero.ctaDashboard": "Open dashboard",
  "landing.hero.ctaStart": "Start building free",
  "landing.hero.watchItBuilt": "Watch it get built",
  "landing.hero.scroll": "Scroll",

  // Landing CTA
  "landing.cta.line1": "Start with",
  "landing.cta.line2": "a blank canvas.",
  "landing.cta.openDashboard": "Open dashboard",
  "landing.cta.openEditor": "Open the editor",

  // Landing Footer
  "landing.footer.tagline": "A visual editor for teams who ship React.",
  "landing.footer.navAria": "Footer",
  "landing.footer.howItWorks": "How it works",
  "landing.footer.pricing": "Pricing",
  "landing.footer.help": "Help",
  "landing.footer.signIn": "Sign in",

  // Landing FAQ
  "landing.faq.headingPrefix": "Questions,",
  "landing.faq.headingAccent": "answered.",
  "landing.faq.q1.title": "Who is WebBuilder for?",
  "landing.faq.q1.content":
    "Freelancers, agencies and product teams where designers and developers work on the same site: designers build visually and developers take the code.",
  "landing.faq.q2.title": "What do I get when I export?",
  "landing.faq.q2.content":
    "A React component for each page, styled with Tailwind classes. Buttons and cards import from shadcn/ui paths, so the project you drop it into needs those set up. Code export is on the Pro plan.",
  "landing.faq.q3.title": "Do I need to know how to code?",
  "landing.faq.q3.content":
    "Not to build pages in the editor. Taking an export into a real project takes some React.",
  "landing.faq.q4.title": "How do I publish my website?",
  "landing.faq.q4.content":
    "Publish from the editor, or export the code and host it wherever you deploy React. Custom domains are on the Pro plan.",

  // Landing Export
  "landing.export.headingPrefix": "Not a screenshot. Not a black box.",
  "landing.export.headingAccent": "Code.",
  "landing.export.point1.title": "A component per page",
  "landing.export.point1.body": "Each page exports as one React component.",
  "landing.export.point2.title": "Tailwind classes",
  "landing.export.point2.body": "Styling is plain className strings.",
  "landing.export.point3.title": "shadcn/ui parts",
  "landing.export.point3.body": "Buttons and cards import from @/components/ui.",
  "landing.export.badge": "Exported",
  "landing.export.codeAria": "Example of an exported React component",
  "landing.export.caption": "Example output, trimmed.",

  // Landing Pricing
  "landing.pricing.headingPrefix": "Start free.",
  "landing.pricing.headingAccent": "Upgrade when you ship.",
  "landing.pricing.monthly": "Monthly",
  "landing.pricing.yearly": "Yearly",
  "landing.pricing.save": "Save {{percent}}%",
  "landing.pricing.popular": "Popular",
  "landing.pricing.perMonthMonthly": "/month, billed monthly",
  "landing.pricing.perMonthYearly": "/month, billed yearly",
} satisfies MessageDictionary;

export const authVi = {
  // AuthShell
  "auth.shell.homeAria": "Trang chủ WebBuilder",
  "auth.shell.overviewAria": "Tổng quan WebBuilder",
  "auth.shell.liveBadge": "Trực tiếp",
  "auth.shell.previewCta": "Bắt đầu thiết kế →",
  "auth.shell.badgeOidc": "OIDC + PKCE",
  "auth.shell.badgeExport": "Xuất React trực tiếp",
  "auth.shell.badgeNoLocalStorage": "Không lưu token ở localStorage",
  "auth.shell.footerHome": "Trang chủ",
  "auth.shell.footerHelp": "Trợ giúp",
  "auth.shell.securedBy": "Bảo mật bởi Zitadel OIDC",

  // AuthShell mode copy
  "auth.shell.signin.kicker": "Truy cập trình soạn thảo",
  "auth.shell.signin.headlinePrefix": "Quay lại",
  "auth.shell.signin.headlineAccent": "canvas.",
  "auth.shell.signin.subtitle":
    "Thiết kế trực quan cùng đội ngũ, cập nhật mọi tệp trực tiếp và xuất mã React sạch không bị ràng buộc.",
  "auth.shell.signup.kicker": "Không gian làm việc miễn phí",
  "auth.shell.signup.headlinePrefix": "Một tệp.",
  "auth.shell.signup.headlineAccent": "Trực tiếp.",
  "auth.shell.signup.subtitle":
    "Tạo tài khoản trong vài giây bằng Google hoặc email — bắt đầu chỉnh sửa và xuất React ngay lập tức.",
  "auth.shell.forgot.kicker": "Khôi phục tài khoản",
  "auth.shell.forgot.headlinePrefix": "Đặt lại",
  "auth.shell.forgot.headlineAccent": "mật khẩu.",
  "auth.shell.forgot.subtitle":
    "Nhập email của bạn và chúng tôi sẽ gửi liên kết khôi phục để đặt mật khẩu mới.",
  "auth.shell.reset.kicker": "Khôi phục tài khoản",
  "auth.shell.reset.headlinePrefix": "Chọn một",
  "auth.shell.reset.headlineAccent": "mật khẩu mới.",
  "auth.shell.reset.subtitle":
    "Chọn mật khẩu mạnh để bảo vệ không gian làm việc WebBuilder của bạn.",
  "auth.shell.verify.kicker": "Xác nhận email",
  "auth.shell.verify.headlinePrefix": "Sắp",
  "auth.shell.verify.headlineAccent": "hoàn tất.",
  "auth.shell.verify.subtitle":
    "Xác nhận email giúp bảo vệ tài khoản và cho phép bạn liên kết Google an toàn sau này.",
  "auth.shell.mfa.kicker": "Bảo vệ bổ sung",
  "auth.shell.mfa.headlinePrefix": "Xác minh",
  "auth.shell.mfa.headlineAccent": "nhanh.",
  "auth.shell.mfa.subtitle":
    "Xác thực bằng ứng dụng tạo mã trước khi mở không gian làm việc của bạn.",

  // AuthPage tabs & common
  "auth.tabs.aria": "Chế độ tài khoản",
  "auth.tabs.signIn": "Đăng nhập",
  "auth.tabs.createAccount": "Tạo tài khoản",
  "auth.error.codePrefix": "mã:",
  "auth.password.show": "Hiện mật khẩu",
  "auth.password.hide": "Ẩn mật khẩu",
  "auth.password.ruleLen": "Từ 8 ký tự",
  "auth.password.ruleCase": "Chữ hoa & thường",
  "auth.password.ruleNum": "Chữ số",
  "auth.password.ruleSym": "Ký tự đặc biệt",
  "auth.otp.digitAria": "Chữ số {{index}}",

  // AuthPage notices
  "auth.notice.verified": "Email đã được xác minh. Bạn có thể đăng nhập ngay.",
  "auth.notice.resetSuccess":
    "Đã cập nhật mật khẩu. Hãy đăng nhập bằng mật khẩu mới.",
  "auth.notice.codeSent": "Chúng tôi đã gửi mã xác minh đến {{email}}.",
  "auth.notice.resetLinkSent":
    "Nếu có tài khoản khớp với email này, liên kết đặt lại sẽ sớm được gửi đến bạn.",
  "auth.notice.codeResent": "Mã xác minh mới đã được gửi.",

  // AuthPage errors
  "auth.error.identity_conflict.title": "Tài khoản đã được liên kết",
  "auth.error.identity_conflict.message":
    "Email này đã gắn với phương thức đăng nhập khác. Hãy đăng nhập bằng phương thức ban đầu hoặc liên kết Google trong cài đặt tài khoản.",
  "auth.error.email_unverified.title": "Vui lòng xác minh email trước",
  "auth.error.email_unverified.message":
    "Địa chỉ email của bạn phải được xác minh trước khi liên kết với tài khoản WebBuilder hiện có.",
  "auth.error.email_required.title": "Cần địa chỉ email",
  "auth.error.email_required.message":
    "Nhà cung cấp danh tính không chia sẻ địa chỉ email cho tài khoản này.",
  "auth.error.email_exists.title": "Tài khoản đã tồn tại",
  "auth.error.email_exists.message":
    "Đã có tài khoản sử dụng email này. Hãy thử đăng nhập.",
  "auth.error.invalid_credentials.title": "Email hoặc mật khẩu không đúng",
  "auth.error.invalid_credentials.message":
    "Vui lòng kiểm tra lại email và mật khẩu rồi thử lại.",
  "auth.error.invalid_password.title": "Mật khẩu chưa đạt yêu cầu",
  "auth.error.invalid_password.message":
    "Sử dụng 8–69 ký tự gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt.",
  "auth.error.invalid_code.title": "Mã không hợp lệ hoặc đã hết hạn",
  "auth.error.invalid_code.message": "Vui lòng yêu cầu mã mới và thử lại.",
  "auth.error.mfa_failed.title": "Xác minh thất bại",
  "auth.error.mfa_failed.message":
    "Mã xác thực 6 chữ số không đúng hoặc phiên làm việc đã hết hạn.",
  "auth.error.oauth_error.title": "Đã hủy đăng nhập",
  "auth.error.oauth_error.message":
    "Đăng nhập bên ngoài đã bị hủy hoặc từ chối. Không có thay đổi nào được thực hiện.",
  "auth.error.invalid_callback.title": "Đăng nhập chưa hoàn tất",
  "auth.error.invalid_callback.message":
    "Phản hồi đăng nhập không đầy đủ. Vui lòng thử lại.",
  "auth.error.invalid_state.title": "Phiên làm việc đã hết hạn",
  "auth.error.invalid_state.message":
    "Phiên đăng nhập của bạn đã hết hạn trước khi hoàn tất. Vui lòng thử lại.",
  "auth.error.login_unavailable.title": "Đăng nhập tạm thời gián đoạn",
  "auth.error.login_unavailable.message":
    "Không thể kết nối đến hệ thống xác thực lúc này. Vui lòng thử lại sau ít phút.",
  "auth.error.auth_failed.title": "Không thể hoàn tất đăng nhập",
  "auth.error.auth_failed.message":
    "Đã xảy ra lỗi trong quá trình xác thực. Vui lòng thử lại.",

  // AuthPage Sign In
  "auth.signin.title": "Chào mừng trở lại",
  "auth.signin.subtitle":
    "Đăng nhập để mở dự án và trình soạn thảo trực tiếp.",
  "auth.signin.google": "Tiếp tục với Google",
  "auth.signin.orEmail": "hoặc email",
  "auth.signin.emailLabel": "Email",
  "auth.signin.emailPlaceholder": "ban@studio.com",
  "auth.signin.passwordLabel": "Mật khẩu",
  "auth.signin.passwordPlaceholder": "Nhập mật khẩu của bạn",
  "auth.signin.forgotPassword": "Quên mật khẩu?",
  "auth.signin.submit": "Đăng nhập",
  "auth.signin.continueWithEmail": "Tiếp tục với email",

  // AuthPage Sign Up
  "auth.signup.title": "Tạo tài khoản của bạn",
  "auth.signup.subtitle": "Bắt đầu thiết kế trực quan và xuất React sạch.",
  "auth.signup.google": "Đăng ký với Google",
  "auth.signup.orEmail": "hoặc tạo bằng email",
  "auth.signup.firstNameLabel": "Tên",
  "auth.signup.firstNamePlaceholder": "Minh",
  "auth.signup.lastNameLabel": "Họ",
  "auth.signup.lastNamePlaceholder": "Nguyễn",
  "auth.signup.emailLabel": "Email công việc",
  "auth.signup.emailPlaceholder": "ban@studio.com",
  "auth.signup.passwordLabel": "Mật khẩu",
  "auth.signup.passwordPlaceholder": "Tối thiểu 8 ký tự",
  "auth.signup.submit": "Tạo tài khoản",
  "auth.signup.continueWithEmail": "Tiếp tục với email",

  // AuthPage Forgot
  "auth.forgot.title": "Đặt lại mật khẩu",
  "auth.forgot.subtitle":
    "Nhập email liên kết với tài khoản và chúng tôi sẽ gửi liên kết đặt lại.",
  "auth.forgot.subtitleSent":
    "Kiểm tra email để lấy liên kết đặt lại hoặc nhập mã thủ công.",
  "auth.forgot.emailLabel": "Email",
  "auth.forgot.emailPlaceholder": "ban@studio.com",
  "auth.forgot.submit": "Gửi liên kết đặt lại",
  "auth.forgot.back": "Quay lại đăng nhập",

  // AuthPage Reset
  "auth.reset.title": "Chọn mật khẩu mới",
  "auth.reset.subtitle":
    "Nhập mật khẩu mạnh để hoàn tất đặt lại tài khoản.",
  "auth.reset.codeLabel": "Mã đặt lại",
  "auth.reset.passwordLabel": "Mật khẩu mới",
  "auth.reset.submit": "Cập nhật mật khẩu",

  // AuthPage Verify
  "auth.verify.title": "Kiểm tra hộp thư",
  "auth.verify.subtitle": "Nhập mã xác minh đã gửi đến địa chỉ email của bạn.",
  "auth.verify.otpAria": "Mã xác minh email",
  "auth.verify.submit": "Xác minh email",
  "auth.verify.resend": "Gửi lại mã",
  "auth.verify.back": "Quay lại đăng nhập",

  // AuthPage MFA
  "auth.mfa.title": "Xác thực hai bước",
  "auth.mfa.subtitle":
    "Nhập mã 6 chữ số từ ứng dụng xác thực để hoàn tất đăng nhập.",
  "auth.mfa.otpAria": "Mã xác thực",
  "auth.mfa.submit": "Vào bảng điều khiển",
  "auth.mfa.differentAccount": "Dùng tài khoản khác",

  // Landing Header
  "landing.header.homeAria": "Trang chủ WebBuilder",
  "landing.header.navAria": "Điều hướng chính",
  "landing.header.navHowItWorks": "Cách hoạt động",
  "landing.header.navExport": "Xuất mã",
  "landing.header.navPricing": "Bảng giá",
  "landing.header.dashboard": "Bảng điều khiển",
  "landing.header.signIn": "Đăng nhập",
  "landing.header.startFree": "Bắt đầu miễn phí",
  "landing.header.openMenu": "Mở menu",
  "landing.header.closeMenu": "Đóng menu",

  // Landing Hero
  "landing.hero.line1": "Cùng nhau xây dựng.",
  "landing.hero.line2Prefix": "Xuất bản dưới dạng ",
  "landing.hero.line2Accent": "React.",
  "landing.hero.cursorDrag": "kéo tôi",
  "landing.hero.cursorHeading": "h1 · Tiêu đề",
  "landing.hero.subtitle":
    "Trình soạn thảo trực quan nơi designer và developer làm việc chung một tệp, trực tiếp, và xuất ra React.",
  "landing.hero.ctaDashboard": "Mở bảng điều khiển",
  "landing.hero.ctaStart": "Bắt đầu miễn phí",
  "landing.hero.watchItBuilt": "Xem cách hoạt động",
  "landing.hero.scroll": "Cuộn xuống",

  // Landing CTA
  "landing.cta.line1": "Bắt đầu với",
  "landing.cta.line2": "trang vẽ trắng.",
  "landing.cta.openDashboard": "Mở bảng điều khiển",
  "landing.cta.openEditor": "Mở trình soạn thảo",

  // Landing Footer
  "landing.footer.tagline": "Trình soạn thảo trực quan cho đội ngũ làm React.",
  "landing.footer.navAria": "Chân trang",
  "landing.footer.howItWorks": "Cách hoạt động",
  "landing.footer.pricing": "Bảng giá",
  "landing.footer.help": "Trợ giúp",
  "landing.footer.signIn": "Đăng nhập",

  // Landing FAQ
  "landing.faq.headingPrefix": "Câu hỏi,",
  "landing.faq.headingAccent": "đã giải đáp.",
  "landing.faq.q1.title": "WebBuilder dành cho ai?",
  "landing.faq.q1.content":
    "Freelancer, agency và đội ngũ sản phẩm nơi designer và developer cùng làm trên một trang web: designer thiết kế trực quan và developer nhận mã nguồn.",
  "landing.faq.q2.title": "Tôi nhận được gì khi xuất mã?",
  "landing.faq.q2.content":
    "Một component React cho mỗi trang, dùng lớp Tailwind. Nút bấm và thẻ import từ đường dẫn shadcn/ui, nên dự án của bạn cần cấu hình sẵn. Tính năng xuất mã nằm trong gói Pro.",
  "landing.faq.q3.title": "Tôi có cần biết lập trình không?",
  "landing.faq.q3.content":
    "Không cần để tạo trang trong trình soạn thảo. Đưa bản xuất vào dự án thực tế sẽ cần một chút kiến thức React.",
  "landing.faq.q4.title": "Làm sao để xuất bản trang web?",
  "landing.faq.q4.content":
    "Xuất bản trực tiếp từ trình soạn thảo, hoặc xuất mã và triển khai ở bất cứ đâu hỗ trợ React. Tên miền riêng nằm trong gói Pro.",

  // Landing Export
  "landing.export.headingPrefix": "Không phải ảnh chụp. Không phải hộp đen.",
  "landing.export.headingAccent": "Là mã nguồn.",
  "landing.export.point1.title": "Mỗi trang một component",
  "landing.export.point1.body": "Mỗi trang được xuất thành một React component.",
  "landing.export.point2.title": "Lớp Tailwind",
  "landing.export.point2.body": "Định kiểu bằng chuỗi className thuần túy.",
  "landing.export.point3.title": "Thành phần shadcn/ui",
  "landing.export.point3.body": "Nút bấm và thẻ import từ @/components/ui.",
  "landing.export.badge": "Đã xuất",
  "landing.export.codeAria": "Ví dụ một React component được xuất",
  "landing.export.caption": "Kết quả ví dụ, đã rút gọn.",

  // Landing Pricing
  "landing.pricing.headingPrefix": "Bắt đầu miễn phí.",
  "landing.pricing.headingAccent": "Nâng cấp khi ra mắt.",
  "landing.pricing.monthly": "Hàng tháng",
  "landing.pricing.yearly": "Hàng năm",
  "landing.pricing.save": "Tiết kiệm {{percent}}%",
  "landing.pricing.popular": "Phổ biến",
  "landing.pricing.perMonthMonthly": "/tháng, thanh toán hàng tháng",
  "landing.pricing.perMonthYearly": "/tháng, thanh toán hàng năm",
} satisfies Readonly<Record<keyof typeof authEn, string>>;
