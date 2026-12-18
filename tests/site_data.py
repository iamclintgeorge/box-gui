"""A small site, as Desk's page and the standard APIs describe it."""

import json

from box_gui.site_desk.desk import build_site_desk

BOOT = {
    "app_data": [
        {
            "app_name": "frappe",
            "app_title": "Framework",
            "app_route": "/desk/build",
            "app_logo_url": "/assets/frappe/logo.svg",
            "on_apps_screen": True,
            "dock": [
                {"link_type": "Sidebar", "link_to": "Users", "title": "Users"},
                {"link_type": "Sidebar", "link_to": "Build", "title": "Build"},
                {"link_type": "URL", "url": "https://example.com"},
            ],
        },
        {"app_name": "frappe_os", "app_route": "/os", "on_apps_screen": True, "dock": []},
        {"app_name": "library", "app_route": "/desk", "on_apps_screen": False, "dock": []},
        {
            "app_name": "gameplan",
            "app_title": "Gameplan",
            "app_route": "/g",
            "on_apps_screen": True,
            "dock": [],
        },
    ],
    "module_sidebars": {
        "Users": {
            "items": [
                {"type": "Link", "link_type": "DocType", "link_to": "User"},
                {"type": "Link", "link_type": "DocType", "link_to": "User"},
                {"type": "Link", "link_type": "DocType", "link_to": "Activity Log"},
                {"type": "Link", "link_type": "DocType", "link_to": "System Settings"},
                {"type": "Section Break", "label": "More"},
            ],
            "workspaces": ["People"],
        },
        "Build": {"items": [{"type": "Link", "link_type": "DocType", "link_to": "ToDo"}], "workspaces": []},
    },
    "user": {
        "name": "Administrator",
        "roles": ["System Manager"],
        "can_read": ["User", "Activity Log", "ToDo", "System Settings"],
        "can_create": ["User", "ToDo"],
        "can_write": ["User", "ToDo"],
        "can_delete": ["ToDo"],
    },
    "user_info": {"Administrator": {"fullname": "Admin"}},
    "module_app": {"core": "frappe", "desk": "frappe"},
    "__messages": {"User": "Person"},
    "sitename": "mysite1",
    "versions": {"frappe": "16.66.0"},
}
DOCTYPES = [
    {"name": "User", "module": "Core"},
    {"name": "Activity Log", "module": "Core"},
    {"name": "ToDo", "module": "Desk"},
    {"name": "Secret", "module": "Core"},
]
CARD_LINKS = [
    {"parent": "People", "number_card_name": "Total Users", "label": "Everyone"},
    {"parent": "People", "number_card_name": "From a report", "label": None},
]
CARDS = [
    {
        "name": "Total Users",
        "type": "Document Type",
        "document_type": "User",
        "function": "Count",
        "aggregate_function_based_on": None,
        "parent_document_type": None,
        "filters_json": '[["User","enabled","=",1]]',
        "dynamic_filters_json": "[]",
    },
    {"name": "From a report", "type": "Report", "document_type": None},
]
DESK_PAGE = f'<script>frappe.boot = {json.dumps(BOOT)};\nfrappe.csrf_token = "abc123";</script>'


def site_desk():
    return build_site_desk(BOOT, "abc123", DOCTYPES, CARD_LINKS, CARDS)
