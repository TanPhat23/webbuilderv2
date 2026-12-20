// Backend API endpoints (used with URLBuilder)
export const API_ENDPOINTS = {
  AGENT_TOKENS: {
    LIST: "/api/v1/agent-tokens",
    CREATE: "/api/v1/agent-tokens",
    REVOKE: (id: string) => `/api/v1/agent-tokens/${id}`,
  },
  FIGMA: {
    STATUS: "/api/v1/integrations/figma",
    CONNECT: "/api/v1/integrations/figma",
    DISCONNECT: "/api/v1/integrations/figma",
    IMPORT: (projectId: string) => `/api/v1/projects/${projectId}/figma/import`,
  },
  WEBHOOKS: {
    LIST: (projectId: string): string => `/api/v1/projects/${projectId}/webhooks`,
    CREATE: (projectId: string): string => `/api/v1/projects/${projectId}/webhooks`,
    UPDATE: (projectId: string, webhookId: string): string =>
      `/api/v1/projects/${projectId}/webhooks/${webhookId}`,
    DELETE: (projectId: string, webhookId: string): string =>
      `/api/v1/projects/${projectId}/webhooks/${webhookId}`,
    DELIVERIES: (projectId: string, webhookId: string): string =>
      `/api/v1/projects/${projectId}/webhooks/${webhookId}/deliveries`,
    TEST: (projectId: string, webhookId: string): string =>
      `/api/v1/projects/${projectId}/webhooks/${webhookId}/test`,
  },
  ELEMENTS: {
    GET: (projectId: string) => `/api/v1/elements/${projectId}`,
    GET_PUBLIC: (projectId: string) => `/api/v1/elements/public/${projectId}`,
    GET_BY_PAGES: "/api/v1/elements/by-pages",
  },
  PROJECTS: {
    GET_PUBLIC: "/api/v1/projects/public",
    GET_USER: "/api/v1/projects/user",
    GET_BY_ID: (id: string) => `/api/v1/projects/${id}`,
    GET_PAGES: (id: string) => `/api/v1/projects/${id}/pages`,
    CREATE: "/api/v1/projects",
    UPDATE: (id: string) => `/api/v1/projects/${id}`,
    DELETE: (id: string) => `/api/v1/projects/${id}`,
    // The API serves page writes at /pages/:projectId/:pageId (pages.routes.go).
    UPDATE_PAGE: (projectId: string, pageId: string) =>
      `/api/v1/pages/${projectId}/${pageId}`,
    DELETE_PAGE: (projectId: string, pageId: string) =>
      `/api/v1/pages/${projectId}/${pageId}`,
    GET_PUBLIC_BY_ID: (id: string) => `/api/v1/projects/public/${id}`,
    GET_PUBLIC_BY_SUBDOMAIN: (subdomain: string) =>
      `/api/v1/projects/public/by-subdomain/${encodeURIComponent(subdomain)}`,
    ACCESS: (id: string) => `/api/v1/projects/${id}/access`,
    PREVIEW_TICKET: (id: string) => `/api/v1/projects/${id}/preview-ticket`,
    PUBLISH: (id: string) => `/api/v1/projects/${id}/publish`,
    UNPUBLISH: (id: string) => `/api/v1/projects/${id}/unpublish`,
    PUBLISH_SNAPSHOTS: (id: string) => `/api/v1/projects/${id}/publish-snapshots`,
    ROLLBACK_SNAPSHOT: (id: string, snapshotId: string) =>
      `/api/v1/projects/${id}/publish-snapshots/${encodeURIComponent(snapshotId)}/rollback`,
    UPDATE_DOMAIN: (id: string) => `/api/v1/projects/${id}/domain`,
    VERIFY_DOMAIN: (id: string) => `/api/v1/projects/${id}/domain/verify`,
  },
  PAGES: {
    CREATE: (projectId: string) => `/api/v1/pages/${projectId}`,
    GET_PUBLIC: (projectId: string) => `/api/v1/pages/public/${projectId}`,
  },
  NOTIFICATIONS: {
    LIST: "/api/v1/notifications",
    SET_READ: (id: string) => `/api/v1/notifications/${id}`,
    READ_ALL: "/api/v1/notifications/read-all",
    PROFILE_UPDATE: "/api/v1/notifications/profile-update",
  },
  SNAPSHOTS: {
    SAVE: (projectId: string) => `/api/v1/snapshots/${projectId}/save`,
    GET: (projectId: string) => `/api/v1/snapshots/${projectId}`,
    LOAD: (projectId: string, snapshotId: string) =>
      `/api/v1/snapshots/${projectId}/${snapshotId}`,
  },
  AI: {
    GENERATE_CONTENT: "/api/v1/ai/generate-content",
    GENERATE_CONTENT_STREAM: "/api/v1/ai/generate-content-stream",
    GENERATE: "/api/1.0.0/ai/generate",
  },
  APP_DATA: {
    SCHEMA: (projectId: string) => `/api/v1/projects/${projectId}/app-data/schema`,
    PLAN: (projectId: string) =>
      `/api/v1/projects/${projectId}/app-data/schema/plan`,
    QUERY: (projectId: string) => `/api/v1/projects/${projectId}/app-data/query`,
    ROWS: (projectId: string, table: string) =>
      `/api/v1/projects/${projectId}/app-data/tables/${encodeURIComponent(table)}/rows`,
    ROW: (projectId: string, table: string, id: string) =>
      `/api/v1/projects/${projectId}/app-data/tables/${encodeURIComponent(table)}/rows/${encodeURIComponent(id)}`,
    PAYOS: (projectId: string) =>
      `/api/v1/projects/${projectId}/app-data/integrations/payos`,
  },
  CMS: {
    CONTENT_TYPES: {
      GET: "/api/v1/content-types",
      CREATE: "/api/v1/content-types",
      GET_BY_PROJECT: (projectId: string): string =>
        `/api/v1/projects/${projectId}/content-types`,
      CREATE_BY_PROJECT: (projectId: string): string =>
        `/api/v1/projects/${projectId}/content-types`,
      GET_BY_ID: (id: string) => `/api/v1/content-types/${id}`,
      UPDATE: (id: string) => `/api/v1/content-types/${id}`,
      DELETE: (id: string) => `/api/v1/content-types/${id}`,
    },
    CONTENT_FIELDS: {
      GET_BY_CONTENT_TYPE: (contentTypeId: string) =>
        `/api/v1/content-types/${contentTypeId}/fields`,
      CREATE: (contentTypeId: string) =>
        `/api/v1/content-types/${contentTypeId}/fields`,
      GET_BY_ID: (contentTypeId: string, fieldId: string) =>
        `/api/v1/content-types/${contentTypeId}/fields/${fieldId}`,
      UPDATE: (contentTypeId: string, fieldId: string) =>
        `/api/v1/content-types/${contentTypeId}/fields/${fieldId}`,
      DELETE: (contentTypeId: string, fieldId: string) =>
        `/api/v1/content-types/${contentTypeId}/fields/${fieldId}`,
    },
    CONTENT_ITEMS: {
      GET_BY_CONTENT_TYPE: (contentTypeId: string) =>
        `/api/v1/content-types/${contentTypeId}/items`,
      CREATE: (contentTypeId: string) =>
        `/api/v1/content-types/${contentTypeId}/items`,
      GET_BY_ID: (contentTypeId: string, itemId: string) =>
        `/api/v1/content-types/${contentTypeId}/items/${itemId}`,
      UPDATE: (contentTypeId: string, itemId: string) =>
        `/api/v1/content-types/${contentTypeId}/items/${itemId}`,
      DELETE: (contentTypeId: string, itemId: string) =>
        `/api/v1/content-types/${contentTypeId}/items/${itemId}`,
    },
    PUBLIC_CONTENT: {
      GET: "/api/v1/public/content",
      GET_ITEM: (contentTypeId: string, slug: string) =>
        `/api/v1/public/content/${contentTypeId}/${slug}`,
    },
  },
  IMAGES: {
    UPLOAD: "/api/v1/images",
    GET_USER: "/api/v1/images",
    UPDATE: (id: string) => `/api/v1/images/${id}`,
    DELETE: (id: string) => `/api/v1/images/${id}`,
  },
  INVITATIONS: {
    CREATE: "/api/v1/invitations",
    GET_BY_PROJECT: (projectId: string) =>
      `/api/v1/invitations/project/${projectId}`,
    GET_PENDING_BY_PROJECT: (projectId: string) =>
      `/api/v1/invitations/project/${projectId}/pending`,
    ACCEPT: "/api/v1/invitations/accept",
    CANCEL: (id: string) => `/api/v1/invitations/${id}/cancel`,
    UPDATE_STATUS: (id: string) => `/api/v1/invitations/${id}/status`,
    DELETE: (id: string) => `/api/v1/invitations/${id}`,
  },
  COLLABORATORS: {
    GET_BY_PROJECT: (projectId: string) =>
      `/api/v1/collaborators/project/${projectId}`,
    UPDATE_ROLE: (id: string) => `/api/v1/collaborators/${id}/role`,
    REMOVE: (id: string) => `/api/v1/collaborators/${id}`,
    REMOVE_SELF: (projectId: string) =>
      `/api/v1/collaborators/project/${projectId}/leave`,
  },
  CUSTOM_ELEMENTS: {
    CREATE: "/api/v1/custom-elements",
    GET_ALL: "/api/v1/custom-elements",
    GET_PUBLIC: "/api/v1/custom-elements/public",
    GET_BY_ID: (id: string) => `/api/v1/custom-elements/${id}`,
    UPDATE: (id: string) => `/api/v1/custom-elements/${id}`,
    DELETE: (id: string) => `/api/v1/custom-elements/${id}`,
    DUPLICATE: (id: string) => `/api/v1/custom-elements/${id}/duplicate`,
  },
  USERS: {
    ME: "/api/v1/users/me",
    SEARCH: "/api/v1/users/search",
    GET_BY_EMAIL: (email: string) => `/api/v1/users/email/${email}`,
    GET_BY_USERNAME: (username: string) => `/api/v1/users/username/${username}`,
  },
  SUBSCRIPTION: {
    STATUS: "/api/subscription/status",
    CANCEL: "/api/subscription/cancel",
    CREATE: "/api/subscription",
    GET: "/api/subscription",
  },
  VNPAY: {
    CREATE_PAYMENT: "/api/vnpay/create-payment",
    RETURN: "/api/vnpay/return",
    IPN: "/api/vnpay/ipn",
  },
  COMMENTS: {
    LIST_BY_PROJECT: (projectId: string) =>
      `/api/v1/projects/${projectId}/comments`,
    CREATE_THREAD: (projectId: string) =>
      `/api/v1/projects/${projectId}/comments`,
    GET_THREAD: (threadId: string) => `/api/v1/comment-threads/${threadId}`,
    UPDATE_THREAD: (threadId: string) => `/api/v1/comment-threads/${threadId}`,
    DELETE_THREAD: (threadId: string) => `/api/v1/comment-threads/${threadId}`,
    ADD_MESSAGE: (threadId: string) =>
      `/api/v1/comment-threads/${threadId}/messages`,
    UPDATE_MESSAGE: (messageId: string) =>
      `/api/v1/comment-messages/${messageId}`,
    DELETE_MESSAGE: (messageId: string) =>
      `/api/v1/comment-messages/${messageId}`,
  },
};

export const NEXT_API_ENDPOINTS = {
  PROJECTS: {
    DELETE: (id: string) => `/api/projects/${id}`,
    UPDATE: (id: string) => `/api/projects/${id}`,
    UPDATE_PAGE: (projectId: string, pageId: string) =>
      `/api/v1/projects/${projectId}/pages/${pageId}`,
    DELETE_PAGE: (projectId: string, pageId: string) =>
      `/api/projects/${projectId}/pages/${pageId}`,
  },
  TOKEN: {
    GET: "/api/gettoken",
  },
};
