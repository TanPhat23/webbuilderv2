import type { MessageDictionary } from "../types";

export const dashboardEn = {
  // Sidebar & Layout
  "dashboard.brand.title": "ProjectHub",
  "dashboard.brand.loading": "Loading...",
  "dashboard.brand.subtitle": "Dashboard",
  "dashboard.brand.notSignedIn": "Not signed in",
  "dashboard.nav.label": "Navigation",
  "dashboard.nav.dashboard": "Dashboard",
  "dashboard.nav.projects": "Projects",
  "dashboard.nav.notifications": "Notifications",
  "dashboard.nav.recentProjects": "Recent Projects",
  "dashboard.quickActions.label": "Quick Actions",
  "dashboard.quickActions.newProject": "New Project",
  "dashboard.quickActions.settings": "Settings",
  "dashboard.quickActions.help": "Help & Support",
  "dashboard.userMenu.profile": "Profile",
  "dashboard.userMenu.settings": "Settings",
  "dashboard.userMenu.logout": "Log out",
  "dashboard.userMenu.defaultName": "User",
  "dashboard.project.untitled": "Untitled project",
  "dashboard.project.fallback": "Project",

  // Filters
  "dashboard.filters.searchPlaceholder": "Search projects...",
  "dashboard.filters.sortViews": "Views",
  "dashboard.filters.sortName": "Name",
  "dashboard.filters.sortCreated": "Created",
  "dashboard.filters.sortModified": "Modified",
  "dashboard.filters.sortAsc": "Sort Ascending",
  "dashboard.filters.sortDesc": "Sort Descending",
  "dashboard.filters.showAll": "Show all projects",
  "dashboard.filters.showPublished": "Show published only",
  "dashboard.filters.gridView": "Grid view",
  "dashboard.filters.listView": "List view",

  // Empty State
  "dashboard.empty.title": "No projects found",
  "dashboard.empty.searchHint": "Try adjusting your search terms or filters",
  "dashboard.empty.createHint": "Create your first project to get started",
  "dashboard.empty.createButton": "Create Project",

  // Project Card & List Item
  "dashboard.project.published": "Published",
  "dashboard.project.draft": "Draft",
  "dashboard.project.edit": "Edit Project",
  "dashboard.project.settings": "Project Settings",
  "dashboard.project.visitLive": "Visit Live Site",
  "dashboard.project.unpublish": "Unpublish",
  "dashboard.project.publish": "Publish",
  "dashboard.project.delete": "Delete",
  "dashboard.project.noDescription": "No description provided",
  "dashboard.project.views": "{{count}} views",
  "dashboard.project.thumbnailAlt": "Project thumbnail",

  // Create Project Dialog
  "dashboard.create.trigger": "Create Project",
  "dashboard.create.title": "Create New Project",
  "dashboard.create.description":
    "Set up a new project to start building your next idea.",
  "dashboard.create.nameLabel": "Project Name",
  "dashboard.create.namePlaceholder": "Enter project name",
  "dashboard.create.descLabel": "Description (Optional)",
  "dashboard.create.descPlaceholder": "Brief description",
  "dashboard.create.cancel": "Cancel",
  "dashboard.create.submitting": "Creating...",
  "dashboard.create.submit": "Create Project",

  // Delete Project Dialog
  "dashboard.delete.title": "Delete Project",
  "dashboard.delete.confirmPrefix": "Are you sure you want to delete",
  "dashboard.delete.thisProject": "this project?",
  "dashboard.delete.warning":
    "This action cannot be undone and will permanently remove all associated data, pages, and elements.",
  "dashboard.delete.cancel": "Cancel",
  "dashboard.delete.deleting": "Deleting...",
  "dashboard.delete.confirm": "Delete Project",

  // Publish Project Dialog
  "dashboard.publish.unpublishTitle": "Unpublish Project",
  "dashboard.publish.publishTitle": "Publish Project",
  "dashboard.publish.unpublishConfirmPrefix":
    "Are you sure you want to unpublish",
  "dashboard.publish.publishConfirmPrefix": "Are you sure you want to publish",
  "dashboard.publish.unpublishWarning":
    "This will make the project inaccessible to public viewers. The project will remain in your dashboard and can be republished at any time.",
  "dashboard.publish.publishWarning":
    "This will make the project publicly accessible. Make sure all content is ready and reviewed before publishing.",
  "dashboard.publish.cancel": "Cancel",
  "dashboard.publish.unpublishing": "Unpublishing...",
  "dashboard.publish.publishing": "Publishing...",

  // Profile
  "profile.title": "My Profile",
  "profile.subtitle": "View and manage your personal information",
  "profile.exportData": "Export Data",
  "profile.loading": "Loading profile...",
  "profile.loadError": "Unable to load profile",
  "profile.backToDashboard": "Back to Dashboard",
  "profile.notProvided": "Not provided",
  "profile.noBio": "No bio yet",
  "profile.stats.projects": "Projects",
  "profile.stats.published": "Published",
  "profile.stats.activity": "Activity",
  "profile.stats.countHint": "Your {{label}} count",

  // Notifications
  "notifications.title": "Notifications",
  "notifications.subtitle":
    "Stay updated with your latest notifications and alerts",
  "notifications.exportReport": "Export Report",

  // Help & Support
  "help.badge": "Help & Support",
  "help.title": "Help & Support Center",
  "help.subtitle":
    "We are always ready to help you. Find quick answers to your questions or contact our professional support team directly.",
  "help.tabs.faq": "FAQ",
  "help.tabs.contact": "Contact",
  "help.tabs.guides": "Guides",
} satisfies MessageDictionary;

export const dashboardVi = {
  // Sidebar & Layout
  "dashboard.brand.title": "ProjectHub",
  "dashboard.brand.loading": "Đang tải...",
  "dashboard.brand.subtitle": "Bảng điều khiển",
  "dashboard.brand.notSignedIn": "Chưa đăng nhập",
  "dashboard.nav.label": "Điều hướng",
  "dashboard.nav.dashboard": "Bảng điều khiển",
  "dashboard.nav.projects": "Dự án",
  "dashboard.nav.notifications": "Thông báo",
  "dashboard.nav.recentProjects": "Dự án gần đây",
  "dashboard.quickActions.label": "Thao tác nhanh",
  "dashboard.quickActions.newProject": "Dự án mới",
  "dashboard.quickActions.settings": "Cài đặt",
  "dashboard.quickActions.help": "Trợ giúp & Hỗ trợ",
  "dashboard.userMenu.profile": "Hồ sơ",
  "dashboard.userMenu.settings": "Cài đặt",
  "dashboard.userMenu.logout": "Đăng xuất",
  "dashboard.userMenu.defaultName": "Người dùng",
  "dashboard.project.untitled": "Dự án chưa đặt tên",
  "dashboard.project.fallback": "Dự án",

  // Filters
  "dashboard.filters.searchPlaceholder": "Tìm kiếm dự án...",
  "dashboard.filters.sortViews": "Lượt xem",
  "dashboard.filters.sortName": "Tên",
  "dashboard.filters.sortCreated": "Ngày tạo",
  "dashboard.filters.sortModified": "Ngày sửa",
  "dashboard.filters.sortAsc": "Sắp xếp tăng dần",
  "dashboard.filters.sortDesc": "Sắp xếp giảm dần",
  "dashboard.filters.showAll": "Hiển thị tất cả dự án",
  "dashboard.filters.showPublished": "Chỉ hiển thị đã xuất bản",
  "dashboard.filters.gridView": "Chế độ lưới",
  "dashboard.filters.listView": "Chế độ danh sách",

  // Empty State
  "dashboard.empty.title": "Không tìm thấy dự án nào",
  "dashboard.empty.searchHint": "Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc",
  "dashboard.empty.createHint": "Tạo dự án đầu tiên để bắt đầu",
  "dashboard.empty.createButton": "Tạo dự án",

  // Project Card & List Item
  "dashboard.project.published": "Đã xuất bản",
  "dashboard.project.draft": "Bản nháp",
  "dashboard.project.edit": "Chỉnh sửa dự án",
  "dashboard.project.settings": "Cài đặt dự án",
  "dashboard.project.visitLive": "Xem trang trực tuyến",
  "dashboard.project.unpublish": "Hủy xuất bản",
  "dashboard.project.publish": "Xuất bản",
  "dashboard.project.delete": "Xóa",
  "dashboard.project.noDescription": "Chưa có mô tả",
  "dashboard.project.views": "{{count}} lượt xem",
  "dashboard.project.thumbnailAlt": "Ảnh thu nhỏ dự án",

  // Create Project Dialog
  "dashboard.create.trigger": "Tạo dự án",
  "dashboard.create.title": "Tạo dự án mới",
  "dashboard.create.description":
    "Thiết lập dự án mới để bắt đầu xây dựng ý tưởng của bạn.",
  "dashboard.create.nameLabel": "Tên dự án",
  "dashboard.create.namePlaceholder": "Nhập tên dự án",
  "dashboard.create.descLabel": "Mô tả (Tùy chọn)",
  "dashboard.create.descPlaceholder": "Mô tả ngắn gọn",
  "dashboard.create.cancel": "Hủy",
  "dashboard.create.submitting": "Đang tạo...",
  "dashboard.create.submit": "Tạo dự án",

  // Delete Project Dialog
  "dashboard.delete.title": "Xóa dự án",
  "dashboard.delete.confirmPrefix": "Bạn có chắc chắn muốn xóa",
  "dashboard.delete.thisProject": "dự án này không?",
  "dashboard.delete.warning":
    "Hành động này không thể hoàn tác và sẽ xóa vĩnh viễn toàn bộ dữ liệu, trang và phần tử liên quan.",
  "dashboard.delete.cancel": "Hủy",
  "dashboard.delete.deleting": "Đang xóa...",
  "dashboard.delete.confirm": "Xóa dự án",

  // Publish Project Dialog
  "dashboard.publish.unpublishTitle": "Hủy xuất bản dự án",
  "dashboard.publish.publishTitle": "Xuất bản dự án",
  "dashboard.publish.unpublishConfirmPrefix":
    "Bạn có chắc chắn muốn hủy xuất bản",
  "dashboard.publish.publishConfirmPrefix": "Bạn có chắc chắn muốn xuất bản",
  "dashboard.publish.unpublishWarning":
    "Dự án sẽ không còn truy cập công khai được. Dự án vẫn nằm trong bảng điều khiển và có thể xuất bản lại bất cứ lúc nào.",
  "dashboard.publish.publishWarning":
    "Dự án sẽ được công khai. Hãy đảm bảo mọi nội dung đã sẵn sàng và được kiểm tra trước khi xuất bản.",
  "dashboard.publish.cancel": "Hủy",
  "dashboard.publish.unpublishing": "Đang hủy xuất bản...",
  "dashboard.publish.publishing": "Đang xuất bản...",

  // Profile
  "profile.title": "Hồ sơ của tôi",
  "profile.subtitle": "Xem và quản lý thông tin cá nhân của bạn",
  "profile.exportData": "Xuất dữ liệu",
  "profile.loading": "Đang tải hồ sơ...",
  "profile.loadError": "Không thể tải hồ sơ",
  "profile.backToDashboard": "Quay lại Bảng điều khiển",
  "profile.notProvided": "Chưa cung cấp",
  "profile.noBio": "Chưa có tiểu sử",
  "profile.stats.projects": "Dự án",
  "profile.stats.published": "Đã xuất bản",
  "profile.stats.activity": "Hoạt động",
  "profile.stats.countHint": "Số lượng {{label}} của bạn",

  // Notifications
  "notifications.title": "Thông báo",
  "notifications.subtitle":
    "Cập nhật các thông báo và cảnh báo mới nhất của bạn",
  "notifications.exportReport": "Xuất báo cáo",

  // Help & Support
  "help.badge": "Trợ giúp & Hỗ trợ",
  "help.title": "Trung tâm Trợ giúp & Hỗ trợ",
  "help.subtitle":
    "Chúng tôi luôn sẵn sàng hỗ trợ bạn. Tìm câu trả lời nhanh cho câu hỏi của bạn hoặc liên hệ trực tiếp với đội ngũ hỗ trợ.",
  "help.tabs.faq": "Câu hỏi thường gặp",
  "help.tabs.contact": "Liên hệ",
  "help.tabs.guides": "Hướng dẫn",
} satisfies Readonly<Record<keyof typeof dashboardEn, string>>;
