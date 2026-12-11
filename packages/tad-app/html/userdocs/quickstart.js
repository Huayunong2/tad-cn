/*
 * The Quick Start's script (quickstart.html): in the app, links open in the
 * browser, and the example and the command line setup come from the app. On
 * the website it does nothing. (In a file of its own, for the page's
 * Content-Security-Policy.)
 */
(function () {
  if (typeof require !== "function") {
    return;
  }
  var electron;
  try {
    electron = require("electron");
  } catch (e) {
    return;
  }
  document.body.classList.add("in-app");
  document.addEventListener("click", function (event) {
    var a = event.target.closest && event.target.closest("a[href]");
    if (a && /^(https?|mailto):/.test(a.getAttribute("href"))) {
      event.preventDefault();
      electron.shell.openExternal(a.href);
    }
  });
  document.getElementById("open-example").addEventListener("click", function () {
    electron.ipcRenderer.invoke("openExample");
  });
  electron.ipcRenderer.invoke("getSetupInfo").then(function (info) {
    var elem = document.getElementById("cmd-line-setup");
    var p = function (html) {
      var e = document.createElement("p");
      e.innerHTML = html;
      return e;
    };
    var code = function (text) {
      var c = document.createElement("code");
      c.textContent = text;
      return c.outerHTML;
    };
    var box = document.createElement("div");
    box.className = "setup";
    if (info.platform === "darwin") {
      var cmd = "sudo ln -s '" + info.appScriptPath + "' /usr/local/bin/tad-cn";
      box.appendChild(p("要在终端使用 " + code("tad-cn") + "，请将启动脚本链接到 " + code("PATH") + " 中的目录。"));
      var row = document.createElement("div");
      row.className = "cmd";
      var pre = document.createElement("pre");
      pre.textContent = cmd;
      var button = document.createElement("button");
      button.textContent = "复制";
      button.addEventListener("click", function () {
        navigator.clipboard.writeText(cmd).then(function () {
          button.textContent = "已复制";
        });
      });
      row.appendChild(pre);
      row.appendChild(button);
      box.appendChild(row);
    } else if (info.platform === "win32") {
      box.appendChild(p("要从命令行运行应用，请在系统设置中搜索“环境变量”，将 " + code(info.exeDir) + " 添加到 " + code("PATH") + "。"));
    } else {
      box.appendChild(p("DEB 安装包提供 " + code("tad-cn") + " 命令。也可直接运行 " + code(info.exePath) + "。"));
    }
    elem.appendChild(box);
  });
})();
