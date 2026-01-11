import Gio from "gi://Gio";
import GObject from "gi://GObject";
import St from "gi://St";
import Clutter from "gi://Clutter";

import {
  Extension,
  gettext as _,
} from "resource:///org/gnome/shell/extensions/extension.js";

import * as PanelMenu from "resource:///org/gnome/shell/ui/panelMenu.js";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";
import * as Main from "resource:///org/gnome/shell/ui/main.js";

const TerminalMenuIndicator = GObject.registerClass(
  class TerminalMenuIndicator extends PanelMenu.Button {
    _init() {
      super._init(0.5, _("Terminal"));

      this.add_child(
        new St.Label({
          text: _("Terminal"),
          y_align: Clutter.ActorAlign.CENTER,
          style_class: "panel-button-label",
        }),
      );
    }

    vfunc_button_press_event(event) {
      if (!this.menu.isOpen) this._reloadMenu();

      return super.vfunc_button_press_event(event);
    }

    _reloadMenu() {
      this.menu.removeAll();

      const launchItem = new PopupMenu.PopupMenuItem(_("Launch"));
      launchItem.insert_child_at_index(
        new St.Icon({
          icon_name: "utilities-terminal-symbolic",
          style_class: "popup-menu-icon",
        }),
        0,
      );
      launchItem.connect("activate", () => {
        this._launchTerminal();
      });
      this.menu.addMenuItem(launchItem);

      this._asyncCommand(
        [
          "sh",
          "-c",
          "podman ps --all --format {{.Names}} 2>/dev/null || docker ps --all --format {{.Names}}",
        ],
        (stdout) => {
          if (!stdout) return;

          const containers = stdout
            .split("\n")
            .map((c) => c.trim())
            .filter(Boolean);
          if (containers.length === 0) return;

          this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

          for (const name of containers) {
            const item = new PopupMenu.PopupMenuItem(name);
            item.connect("activate", () => {
              this._launchContainer(name);
            });
            this.menu.addMenuItem(item);
          }
        },
      );
    }

    _launchTerminal(command) {
      const app = Gio.AppInfo.create_from_commandline(
        command ?? "ptyxis",
        null,
        Gio.AppInfoCreateFlags.SUPPORTS_STARTUP_NOTIFICATION,
      );
      app?.launch([], null);
    }

    _launchContainer(container) {
      const cmd = `
      podman start ${container} 2>/dev/null ||
      docker start ${container} 2>/dev/null || true;
      podman exec -it ${container} sh ||
      docker exec -it ${container} sh
    `;

      this._launchTerminal(`ptyxis -- sh -c "${cmd}"`);
    }

    /* ---------- Async shell ---------- */

    _asyncCommand(argv, callback) {
      const proc = new Gio.Subprocess({
        argv,
        flags:
          Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
      });

      proc.init(null);
      proc.communicate_utf8_async(null, null, (proc, res) => {
        try {
          const [, stdout] = proc.communicate_utf8_finish(res);
          callback(stdout.trim());
        } catch (e) {
          logError(e);
        }
      });
    }
  },
);

export default class TerminalMenuExtension extends Extension {
  enable() {
    this._indicator = new TerminalMenuIndicator();
    Main.panel.addToStatusArea(this.uuid, this._indicator, 1, "left");
  }

  disable() {
    this._indicator?.destroy();
    this._indicator = null;
  }
}
