# -*- coding: utf-8 -*-
"""Camada visual do Cálculo de Dose desktop.

Mantém a interface 100% Tkinter nativa, mas aproxima a hierarquia visual da
versão web: sidebar limpa, cartões de módulos, ícones de frascos e paleta clara.
"""
from __future__ import annotations

import tkinter as tk
from tkinter import ttk


def _colors(self):
    if self.theme == "dark":
        return {
            "bg": "#101722", "surface": "#182231", "surface2": "#202d3e",
            "text": "#eff4fb", "muted": "#9aabc0", "border": "#2c3b4f",
            "primary": "#3988ef", "primary_hover": "#2675dd", "accent": "#8bbcff",
            "success": "#2e9b75", "danger": "#d85d66", "input": "#111c29",
            "sidebar": "#121c29", "selected": "#223b5b", "warning": "#60471d",
            "blue_soft": "#1c3554", "purple_soft": "#302a53", "green_soft": "#1d3b35",
            "amber_soft": "#473721",
        }
    return {
        "bg": "#f3f6fb", "surface": "#ffffff", "surface2": "#f7f9fc",
        "text": "#1b2940", "muted": "#718198", "border": "#dfe6f0",
        "primary": "#2878e8", "primary_hover": "#1767d2", "accent": "#2672d8",
        "success": "#16835d", "danger": "#c44750", "input": "#ffffff",
        "sidebar": "#ffffff", "selected": "#edf4ff", "warning": "#fff3d9",
        "blue_soft": "#eaf2ff", "purple_soft": "#f1edff", "green_soft": "#e8f8f1",
        "amber_soft": "#fff5e7",
    }


def _configure_styles(self):
    c = self.colors()
    self.root.configure(bg=c["bg"])
    style = ttk.Style(self.root)
    try:
        style.theme_use("clam")
    except tk.TclError:
        pass
    style.configure("TFrame", background=c["bg"])
    style.configure("Surface.TFrame", background=c["surface"], bordercolor=c["border"])
    style.configure("Surface2.TFrame", background=c["surface2"], bordercolor=c["border"])
    style.configure("Sidebar.TFrame", background=c["sidebar"])
    style.configure("TLabel", background=c["bg"], foreground=c["text"], font=("Segoe UI", 10))
    style.configure("Surface.TLabel", background=c["surface"], foreground=c["text"], font=("Segoe UI", 10))
    style.configure("Muted.TLabel", background=c["bg"], foreground=c["muted"], font=("Segoe UI", 9))
    style.configure("SurfaceMuted.TLabel", background=c["surface"], foreground=c["muted"], font=("Segoe UI", 9))
    style.configure("Title.TLabel", background=c["bg"], foreground=c["text"], font=("Segoe UI", 24, "bold"))
    style.configure("CardTitle.TLabel", background=c["surface"], foreground=c["text"], font=("Segoe UI", 12, "bold"))
    style.configure("Brand.TLabel", background=c["sidebar"], foreground=c["text"], font=("Segoe UI", 14, "bold"))
    style.configure("TEntry", fieldbackground=c["input"], foreground=c["text"], insertcolor=c["text"], bordercolor=c["border"], lightcolor=c["border"], darkcolor=c["border"], padding=10)
    style.map("TEntry", bordercolor=[("focus", c["primary"])], lightcolor=[("focus", c["primary"])], darkcolor=[("focus", c["primary"])])
    style.configure("TCombobox", fieldbackground=c["input"], background=c["input"], foreground=c["text"], arrowcolor=c["muted"], bordercolor=c["border"], lightcolor=c["border"], darkcolor=c["border"], padding=9)
    style.map("TCombobox", fieldbackground=[("readonly", c["input"])], foreground=[("readonly", c["text"])], bordercolor=[("focus", c["primary"])])
    style.configure("Primary.TButton", background=c["primary"], foreground="#ffffff", borderwidth=0, padding=(16, 11), font=("Segoe UI", 10, "bold"), focusthickness=0)
    style.map("Primary.TButton", background=[("active", c["primary_hover"]), ("disabled", c["border"])], foreground=[("disabled", c["muted"])])
    style.configure("TButton", background=c["surface2"], foreground=c["text"], borderwidth=0, padding=(13, 9), font=("Segoe UI", 9, "bold"), focusthickness=0)
    style.map("TButton", background=[("active", c["selected"])], foreground=[("active", c["accent"])])
    style.configure("Danger.TButton", background=c["surface2"], foreground=c["danger"], borderwidth=0, padding=(11, 8), font=("Segoe UI", 9, "bold"))
    style.map("Danger.TButton", background=[("active", c["border"])])
    style.configure("Nav.TButton", background=c["sidebar"], foreground=c["muted"], anchor="w", padding=(16, 12), borderwidth=0, font=("Segoe UI", 10), focusthickness=0)
    style.map("Nav.TButton", background=[("active", c["selected"])], foreground=[("active", c["accent"])])
    style.configure("SelectedNav.TButton", background=c["selected"], foreground=c["accent"], anchor="w", padding=(16, 12), borderwidth=0, font=("Segoe UI", 10, "bold"), focusthickness=0)
    style.configure("Treeview", background=c["surface"], fieldbackground=c["surface"], foreground=c["text"], rowheight=36, bordercolor=c["border"], font=("Segoe UI", 9))
    style.configure("Treeview.Heading", background=c["surface2"], foreground=c["muted"], font=("Segoe UI", 9, "bold"), padding=10, borderwidth=0)
    style.map("Treeview", background=[("selected", c["selected"])], foreground=[("selected", c["text"])])
    style.configure("TCheckbutton", background=c["surface"], foreground=c["text"], font=("Segoe UI", 9))


def _draw_rounded_rect(self, canvas, x1, y1, x2, y2, radius, color):
    points = [
        x1 + radius, y1, x2 - radius, y1, x2, y1, x2, y1 + radius,
        x2, y2 - radius, x2, y2, x2 - radius, y2, x1 + radius, y2,
        x1, y2, x1, y2 - radius, x1, y1 + radius, x1, y1,
    ]
    canvas.create_polygon(points, smooth=True, splinesteps=24, fill=color, outline=color)


def _build_shell(self):
    for child in self.root.winfo_children():
        child.destroy()
    c = self.colors()
    shell = ttk.Frame(self.root, style="TFrame")
    shell.pack(fill="both", expand=True)
    self.sidebar = ttk.Frame(shell, style="Sidebar.TFrame", width=238)
    self.sidebar.pack(side="left", fill="y")
    self.sidebar.pack_propagate(False)

    brand = ttk.Frame(self.sidebar, style="Sidebar.TFrame")
    brand.pack(fill="x", padx=20, pady=(26, 34))
    mark = tk.Canvas(brand, width=38, height=38, bg=c["sidebar"], highlightthickness=0)
    mark.pack(side="left", padx=(0, 10))
    self._draw_rounded_rect(mark, 1, 1, 37, 37, 10, c["primary"])
    mark.create_text(19, 19, text="↗", fill="#ffffff", font=("Segoe UI", 18, "bold"))
    ttk.Label(brand, text="Cálculo de Dose", style="Brand.TLabel").pack(side="left")

    ttk.Label(self.sidebar, text="MENU", background=c["sidebar"], foreground=c["muted"], font=("Segoe UI", 8, "bold")).pack(anchor="w", padx=24, pady=(0, 10))
    self.nav_buttons = {}
    nav = [
        ("home", "⌂   Visão geral"),
        ("calculator", "⊞   Calculadoras"),
        ("conversion", "⇄   Conversão"),
        ("history", "◷   Cálculos salvos"),
        ("products", "▦   Produtos cadastrados"),
    ]
    for key, label in nav:
        btn = ttk.Button(self.sidebar, text=label, style="Nav.TButton", command=lambda k=key: self.show_page(k))
        btn.pack(fill="x", padx=12, pady=3)
        self.nav_buttons[key] = btn
    ttk.Frame(self.sidebar, style="Sidebar.TFrame").pack(fill="both", expand=True)

    self.body = ttk.Frame(shell, style="TFrame")
    self.body.pack(side="left", fill="both", expand=True)
    top = ttk.Frame(self.body, style="TFrame")
    top.pack(fill="x", padx=30, pady=(22, 8))
    ttk.Button(top, text=("☾  Tema escuro" if self.theme == "light" else "☀  Tema claro"), command=self.toggle_theme).pack(side="right", padx=(8, 0))
    ttk.Button(top, text="Backup / Restaurar", command=self.backup_menu).pack(side="right")
    self.content = ttk.Frame(self.body, style="TFrame")
    self.content.pack(fill="both", expand=True, padx=30, pady=(14, 12))
    footer = ttk.Frame(self.body, style="TFrame")
    footer.pack(fill="x", padx=30, pady=(0, 16))
    ttk.Label(footer, text="Cálculo de Dose · confira sempre a dose, a unidade e as informações do rótulo/bula antes da aplicação.", style="Muted.TLabel").pack(anchor="w")


def _page_heading(self, title, subtitle=""):
    head = ttk.Frame(self.content, style="TFrame")
    head.pack(fill="x", pady=(2, 22))
    ttk.Label(head, text=title, style="Title.TLabel").pack(anchor="w")
    if subtitle:
        ttk.Label(head, text=subtitle, style="Muted.TLabel").pack(anchor="w", pady=(4, 0))


def _card(self, parent, padding=16):
    frame = ttk.Frame(parent, style="Surface.TFrame", padding=padding, relief="solid", borderwidth=1)
    frame.configure(relief="solid", borderwidth=1)
    return frame


def _draw_product_icons(self, parent, count, tile_bg, icon_fg):
    widths = {1: 42, 2: 54, 3: 66}
    width = widths[count]
    canvas = tk.Canvas(parent, width=width, height=42, bg=tile_bg, highlightthickness=0)
    canvas.pack(anchor="w")
    for i in range(count):
        cx = (i + 0.5) * width / count
        canvas.create_rectangle(cx - 3.6, 5, cx + 3.6, 8, outline=icon_fg, width=1.5)
        canvas.create_rectangle(cx - 4.6, 8, cx + 4.6, 14, outline=icon_fg, width=1.5)
        points = [cx - 4.6, 13, cx - 6.8, 16, cx - 8, 18, cx - 8, 33,
                  cx - 6, 36, cx + 6, 36, cx + 8, 33, cx + 8, 18,
                  cx + 6.8, 16, cx + 4.6, 13]
        canvas.create_polygon(points, smooth=True, splinesteps=12, fill=tile_bg, outline=icon_fg, width=1.5)
        canvas.create_line(cx - 6, 27, cx + 6, 27, fill=icon_fg, width=1.3)


def _render_home(self):
    self.page_heading("Calculadoras", "Escolha o tipo de cálculo para começar.")
    grid = ttk.Frame(self.content, style="TFrame")
    grid.pack(fill="x")
    c = self.colors()
    modules = [
        ("1 produto", "Calcule a dose de um produto por recipiente.", 1, "◉", c["blue_soft"], c["primary"]),
        ("Mistura dupla", "Calcule dois produtos separadamente.", 2, "◉  ◉", c["purple_soft"], "#8173df" if self.theme == "light" else "#b0a3ff"),
        ("Mistura tripla", "Calcule três produtos separadamente.", 3, "◉  ◉  ◉", c["green_soft"], c["success"]),
        ("Conversão g i.a. → p.c.", "Converta ingrediente ativo em produto comercial.", 0, "⇄", c["amber_soft"], "#c58a2f" if self.theme == "light" else "#f0c16e"),
    ]
    for idx, (title, desc, mode, icon, tile_bg, icon_fg) in enumerate(modules):
        card = self.card(grid, 16)
        card.grid(row=0, column=idx, sticky="nsew", padx=(0 if idx == 0 else 7, 7 if idx < 3 else 0), pady=5)
        if mode in (1, 2, 3):
            self.draw_product_icons(card, mode, tile_bg, icon_fg)
        else:
            tile = tk.Canvas(card, width=42, height=42, bg=tile_bg, highlightthickness=0)
            tile.pack(anchor="w")
            tile.create_text(21, 21, text=icon, fill=icon_fg, font=("Segoe UI", 17, "bold"))
        ttk.Label(card, text=title, style="CardTitle.TLabel", wraplength=210).pack(anchor="w", pady=(15, 5))
        ttk.Label(card, text=desc, style="SurfaceMuted.TLabel", wraplength=215, justify="left").pack(anchor="w", pady=(0, 16))
        action = ttk.Button(card, text="Abrir calculadora  →" if mode else "Abrir conversão  →", style="Primary.TButton" if mode else "TButton", command=(lambda m=mode: self.start_calculator(m)) if mode else (lambda: self.show_page("conversion")))
        action.pack(anchor="w")
        grid.columnconfigure(idx, weight=1, uniform="module")

    shortcuts = ttk.Frame(self.content, style="TFrame")
    shortcuts.pack(fill="x", pady=(18, 0))
    for title, subtitle, page, icon, tile_bg, icon_fg in [
        ("Cálculos salvos", "Consulte tratamentos anteriores e exporte relatórios Excel.", "history", "◷", c["blue_soft"], c["primary"]),
        ("Produtos cadastrados", "Gerencie nomes comerciais, ingredientes ativos e formulações.", "products", "▦", c["purple_soft"], "#8173df" if self.theme == "light" else "#b0a3ff"),
    ]:
        shortcut = self.card(shortcuts, 17)
        shortcut.pack(side="left", fill="both", expand=True, padx=(0, 8))
        row = ttk.Frame(shortcut, style="Surface.TFrame")
        row.pack(fill="x")
        tile = tk.Frame(row, bg=tile_bg, width=38, height=38)
        tile.pack(side="left", padx=(0, 12))
        tile.pack_propagate(False)
        tk.Label(tile, text=icon, bg=tile_bg, fg=icon_fg, font=("Segoe UI", 15, "bold")).pack(expand=True)
        textblock = ttk.Frame(row, style="Surface.TFrame")
        textblock.pack(side="left", fill="x", expand=True)
        ttk.Label(textblock, text=title, style="CardTitle.TLabel").pack(anchor="w")
        ttk.Label(textblock, text=subtitle, style="SurfaceMuted.TLabel", wraplength=420).pack(anchor="w", pady=(5, 0))
        ttk.Button(shortcut, text="Abrir lista  →", command=lambda p=page: self.show_page(p)).pack(anchor="e", pady=(12, 0))


def apply_visual_redesign(cls):
    """Install the updated theme and home dashboard on DoseApp."""
    original_init = cls.__init__

    def init(self, root):
        original_init(self, root)
        self.root.geometry("1360x900")
        self.root.minsize(1120, 740)

    cls.__init__ = init
    cls.colors = _colors
    cls._configure_styles = _configure_styles
    cls._draw_rounded_rect = _draw_rounded_rect
    cls._build_shell = _build_shell
    cls.page_heading = _page_heading
    cls.card = _card
    cls.draw_product_icons = _draw_product_icons
    cls.render_home = _render_home
