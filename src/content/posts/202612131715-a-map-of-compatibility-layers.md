---
title: A map of compatibility layers
date: '2026-12-13T17:15:00Z'
description: How a program built for one computer runs on another. Three gaps, the layers that close them, and live figures.
interactive: true
---

My [AYN Thor](https://www.ayntec.com/) is an Android-style gaming handheld with a <span class="lg lg-snapdragon" aria-hidden="true"></span>[Snapdragon](https://en.wikipedia.org/wiki/Qualcomm_Snapdragon) chip. It ships with Android; mine runs Linux. And at the login screen, I can pick a Windows XP desktop instead of the usual one: [Luna](https://en.wikipedia.org/wiki/Windows_XP_visual_styles) theme, Start button, the real `explorer.exe` from my own XP install disc. Nothing about that machine is a PC.

<figure class="photo">
  <img src="/vault-assets/thor-xp-desktop.jpg" alt="An AYN Thor handheld showing a Windows XP desktop: the Start menu is open with Linux apps such as Konsole and Dolphin listed beside Windows items, and a window reports the device as AYN Thor" width="1400" height="1045" loading="lazy">
  <figcaption>My Thor at the XP desktop. The Start menu mixes Windows items with Linux apps (marked "(Linux)"), and the Armada Tools window says which machine this really is.</figcaption>
</figure>

To a Linux user this looks like black magic. It isn't one trick, though. It's a stack of ordinary layers, each fixing one specific mismatch between what the program expects and what the machine is. Once you can name the mismatches, every compatibility tool you've heard of (Wine, Proton, box64, FEX, Rosetta, WoW64, WSL, Prism) falls into place.

This post is that map.[^logos] The project that runs XP on my Thor, [win4wine](https://github.com/mikuta0407/win4wine), documents its own internals well, so I'll use it only as the worked example at the end.[^thor] The figures are live: pick options, press buttons. Collapsed detours hold side topics.

[^logos]: The small logos next to project names come from [Simple Icons](https://simpleicons.org/) (released under CC0) and, for box64, FEX, Waydroid and Winlator, from each project's own repository. Each logo belongs to its project or company. Windows, DirectX, Prism, DXVK, VKD3D-Proton and a few others have no logo here, because I found no copy with a clear licence to reuse it.

[^thor]: My port to the Thor, with notes on everything that went wrong along the way, is [tslmy/thor-win4wine](https://github.com/tslmy/thor-win4wine).

## What a program expects

A compiled program is two kinds of things mixed together:

- **Instructions** for the processor: add these, compare those, jump there. They're encoded as bytes, and those bytes mean something only to one family of processors. An *[instruction set](https://en.wikipedia.org/wiki/Instruction_set_architecture)* is that family's language: [x86](https://en.wikipedia.org/wiki/X86) for Intel and AMD, [ARM64](https://en.wikipedia.org/wiki/AArch64) for phones, Apple silicon and the Raspberry Pi.
- **Calls** into the operating system and its libraries: open this file, draw this window, play this sound. A Windows program calls Windows' [DLLs](https://en.wikipedia.org/wiki/Dynamic-link_library) (`kernel32.dll`, `user32.dll`…), a Linux program calls the Linux kernel and libraries like [`libc`](https://en.wikipedia.org/wiki/C_standard_library).

Instructions land on the CPU; calls land on the OS. That split is most of what you need, because each side can be fixed on its own.

## Three gaps

Line up what a program expects against what a machine offers, and there are three ways they can disagree:

| Gap | What's mismatched | Closed by |
| --- | --- | --- |
| **Chip** | The program's instructions are x86, the CPU speaks ARM64 | A translator: <img class="lg" src="/logos/box64.png" alt="" width="64" height="64">[box64](https://github.com/ptitSeb/box64), <img class="lg" src="/logos/fex.png" alt="" width="64" height="64">[FEX](https://fex-emu.com/), <span class="lg lg-qemu" aria-hidden="true"></span>[QEMU](https://www.qemu.org/docs/master/user/main.html), <span class="lg lg-apple" aria-hidden="true"></span>[Rosetta 2](https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment), [Prism](https://learn.microsoft.com/en-us/windows/arm/apps-on-arm-x86-emulation) |
| **OS** | The program calls Windows, the machine runs Linux or macOS | A reimplementation of the OS's API (<span class="lg lg-wine" aria-hidden="true"></span>[Wine](https://www.winehq.org/)), or the real OS in a virtual machine ([WSL 2](https://learn.microsoft.com/en-us/windows/wsl/compare-versions)) |
| **Size** | A 32-bit program on a 64-bit system, whose libraries are all 64-bit | [WoW64](https://learn.microsoft.com/en-us/windows/win32/winprog64/running-32-bit-applications), which converts 32-bit calls into 64-bit ones |

Graphics is part of the OS gap, but big enough to have its own projects: Windows games speak [Direct3D](https://en.wikipedia.org/wiki/Direct3D), while Linux drivers speak <span class="lg lg-vulkan" aria-hidden="true"></span>[Vulkan](https://www.vulkan.org/) and <span class="lg lg-opengl" aria-hidden="true"></span>[OpenGL](https://www.opengl.org/), and Macs speak [Metal](https://developer.apple.com/metal/). Most stacks also carry support layers, such as libraries, that close no gap of their own.

Try it: pick a program and a machine, and see which layers stand in between.

<figure class="widget wide sx-cl" data-widget="compatstack" data-logos="/logos/">
  <figcaption><strong>What stands between a program and a machine.</strong> Top: the program. Bottom: the CPU. Every layer in between closes one gap, and its colour says which. The overview on top shows all fifteen pairs at once, with the layers grouped by gap (graphics and library layers are left out of it); tap a name there or use the buttons.</figcaption>
  <div class="sx-controls">
    <span class="sx-rowlabel">Program</span>
    <span class="sx-seg" role="group" aria-label="Program"><button data-prog="w64" aria-pressed="true">64-bit Windows</button><button data-prog="w32" aria-pressed="false">32-bit Windows</button><button data-prog="lx" aria-pressed="false">x86-64 Linux</button></span>
  </div>
  <div class="sx-controls">
    <span class="sx-rowlabel">Machine</span>
    <span class="sx-seg" role="group" aria-label="Machine"><button data-mach="winpc" aria-pressed="false">Windows PC</button><button data-mach="linpc" aria-pressed="true">Linux PC</button><button data-mach="linarm" aria-pressed="false">ARM64 Linux</button><button data-mach="winarm" aria-pressed="false">Windows on ARM</button><button data-mach="mac" aria-pressed="false">Apple silicon Mac</button></span>
  </div>
  <div class="sx-cl-stack" aria-live="polite"></div>
  <p class="sx-note" aria-live="polite">&nbsp;</p>
</figure>

A few patterns stand out:

- **Each gap gets its own layer, and the layers stack.** A 32-bit Windows program on ARM64 Linux needs all three, which is exactly my Thor.
- **The same gap is closed by different tools on different platforms.** The chip gap is box64 or FEX on Linux, Rosetta 2 on a Mac, Prism on Windows. They do the same job.
- **No layer closes the OS gap and the chip gap at once.** Wine doesn't care what CPU it runs on, and box64 doesn't care what the program calls. That separation is why the pieces can be mixed so freely.

## The OS gap: reimplement the API, or bring the real OS

There are two ways to make a Windows program happy on Linux. You can run actual Windows in a [virtual machine](https://en.wikipedia.org/wiki/Virtual_machine). Or you can write your own versions of the DLLs it calls, which turn each Windows call into Linux work. That second road is <span class="lg lg-wine" aria-hidden="true"></span>**[Wine](https://www.winehq.org/)**, started in 1993,[^wine1993] and still the backbone of everything else in this section.

When a program calls `CreateWindowExW`, Wine's own `user32.dll` answers it and, in the end, asks [X11](https://www.x.org/) or <span class="lg lg-wayland" aria-hidden="true"></span>[Wayland](https://wayland.freedesktop.org/) for a window. When it opens `C:\Windows\win.ini`, Wine maps that to a folder in your home directory, called a *prefix*: a fake C: drive plus a [registry](https://en.wikipedia.org/wiki/Windows_Registry). A background process, `wineserver`, plays the parts of the Windows kernel that programs share, such as handles, messages and locks.[^winedirs]

The name says what Wine is not: "Wine Is Not an Emulator."[^wine] It doesn't touch instructions at all. On an x86-64 PC, a Windows program's code runs directly on the processor, at full speed; only its calls take a detour through Wine.

[^wine]: [WineHQ](https://www.winehq.org/) calls the name "originally an acronym for Wine Is Not an Emulator". Its [FAQ](https://www.winehq.org/FAQ) is more careful: asked whether Wine is an emulator, it answers "not exactly, but partly", because Wine does stand in for parts of Windows. What it never does is translate the program's instructions, which is the sense that matters here.

[^wine1993]: The first release in [Wine's git history](https://github.com/wine-mirror/wine/commit/2c25c3e9442c69bd2402f94f264f0aafa58b00e0), version 0.0.2, is dated 29 June 1993.

[^winedirs]: The [`wine` manual page](https://github.com/wine-mirror/wine/blob/master/tools/wine/wine.man.in) puts the prefix at `~/.wine` unless `WINEPREFIX` says otherwise, with drive letters as links in its `dosdevices` folder. The [`wineserver` manual page](https://github.com/wine-mirror/wine/blob/master/server/wineserver.man.in) describes it as providing "roughly the same services that the Windows kernel provides on Windows".

### Graphics: Direct3D into Vulkan

Games mostly talk to the GPU through Direct3D, which Linux drivers don't speak. Wine has its own Direct3D code, [WineD3D](https://github.com/wine-mirror/wine/tree/master/dlls/wined3d), which draws through OpenGL unless you switch on its newer Vulkan renderer.[^wined3d] But the projects that changed gaming on Linux translate into Vulkan directly: [DXVK](https://github.com/doitsujin/dxvk) for Direct3D 8 to 11, and [VKD3D-Proton](https://github.com/HansKristian-Work/vkd3d-proton) for Direct3D 12.[^dxvk] On a Mac, the target is Metal: Apple's [Game Porting Toolkit](https://developer.apple.com/games/game-porting-toolkit/), itself built on Wine, brings its own Direct3D-to-Metal translator,[^gptk] or DXVK can run on a Vulkan-on-Metal layer such as [MoltenVK](https://github.com/KhronosGroup/MoltenVK).[^moltenvk]

<figure class="widget wide sx-cl" data-widget="gfxpath" data-logos="/logos/">
  <figcaption><strong>From Direct3D to the GPU.</strong> The road a Windows game's drawing calls take on each kind of machine. The overview on top shows every road at once, with the translators grouped by what they turn the calls into; tap a name there or use the buttons. Below it, the picked road as a stack: purple layers translate, the rest belong to the machine. Only the graphics layers are shown.</figcaption>
  <div class="sx-controls">
    <span class="sx-rowlabel">Game uses</span>
    <span class="sx-seg" role="group" aria-label="Game uses"><button data-api="d11" aria-pressed="true">Direct3D 8 to 11</button><button data-api="d12" aria-pressed="false">Direct3D 12</button></span>
  </div>
  <div class="sx-controls">
    <span class="sx-rowlabel">Machine</span>
    <span class="sx-seg" role="group" aria-label="Machine"><button data-gmach="win" aria-pressed="false">Windows PC</button><button data-gmach="lin" aria-pressed="true">Linux PC</button><button data-gmach="macvk" aria-pressed="false">Mac, through Vulkan</button><button data-gmach="macgptk" aria-pressed="false">Mac, Game Porting Toolkit</button></span>
  </div>
  <div class="sx-cl-stack" aria-live="polite"></div>
  <p class="sx-note" aria-live="polite">&nbsp;</p>
</figure>

[^wined3d]: [Wine 11.0 release notes](https://github.com/wine-mirror/wine/blob/wine-11.0/ANNOUNCE.md), under Direct3D: "the Vulkan renderer can be used by setting `renderer` to `vulkan`".

[^dxvk]: From their own READMEs: [DXVK](https://github.com/doitsujin/dxvk/blob/master/README.md) is "a Vulkan-based translation layer for Direct3D 8/9/10/11", and [vkd3d-proton](https://github.com/HansKristian-Work/vkd3d-proton/blob/master/README.md) "aims to implement the full Direct3D 12 API on top of Vulkan".

[^gptk]: Apple's [Game Porting Toolkit page](https://developer.apple.com/games/game-porting-toolkit/) offers an "evaluation environment for Windows games" that runs an unmodified Windows executable on Apple silicon. [MacStories](https://www.macstories.net/linked/apples-game-porting-toolkits-support-for-directx-12-is-a-big-deal-for-gaming-on-the-mac/) reported at launch that the toolkit "largely takes place as a 20,000 line of code patch to Wine".

[^moltenvk]: The [MoltenVK README](https://github.com/KhronosGroup/MoltenVK/blob/main/README.md) now opens with a deprecation notice: for Vulkan on Metal, Khronos recommends a newer driver, [KosmicKrisp](https://docs.mesa3d.org/drivers/kosmickrisp.html), on Apple silicon Macs.

[Proton](https://github.com/ValveSoftware/Proton), the thing that makes Windows games "just work" on a <span class="lg lg-steam" aria-hidden="true"></span>[Steam Deck](https://www.steamdeck.com/), isn't a different technique. It's Wine plus DXVK plus VKD3D-Proton plus a lot of game-specific fixes, packaged by Valve.[^proton] [CrossOver](https://www.codeweavers.com/crossover) is a commercial package of the same kind, for Macs as well as Linux, sold by CodeWeavers, which [describes itself](https://codeweavers.com/open-source) as the largest supporter of the Wine project.

[^proton]: Proton's [list of submodules](https://github.com/ValveSoftware/Proton/blob/proton_11.0/.gitmodules) includes `wine`, `dxvk` and `vkd3d-proton`. On the Proton 11.0 branch it also includes `FEX`.

<details class="detour">
<summary>Detour: the same trick in other directions</summary>

Reimplementing someone else's API is a general idea, and it runs in every direction:

- **Linux on Windows.** [WSL 1](https://learn.microsoft.com/en-us/windows/wsl/compare-versions) translated Linux [system calls](https://en.wikipedia.org/wiki/System_call) into Windows ones, which is Wine in reverse. WSL 2 gave up on that and runs a real Linux kernel in a small virtual machine, which, by [Microsoft's own comparison](https://learn.microsoft.com/en-us/windows/wsl/compare-versions), brings full system call compatibility and better performance.
- **macOS on Linux.** [Darling](https://www.darlinghq.org/) reimplements macOS's libraries on Linux, the way Wine does for Windows. Its [README](https://github.com/darlinghq/darling/blob/master/README.md) says many command-line tools already work, while support for apps with windows is still in development.
- **Android on Linux.** <img class="lg" src="/logos/waydroid.png" alt="" width="64" height="64">[Waydroid](https://waydro.id/) runs Android's own [user space](https://en.wikipedia.org/wiki/User_space_and_kernel_space) in a [container](https://en.wikipedia.org/wiki/Containerization_(computing)) on the Linux kernel ([its README](https://github.com/waydroid/waydroid/blob/main/README.md) explains how), which works because Android already is Linux underneath.

The pattern: where the two systems are close (Android on Linux), share the kernel. Where they're far apart and the target is huge (Linux on Windows), bring the real OS in a VM. Reimplementing is the hard middle road, and in my view Wine is the one project on it that truly succeeded.

</details>

## The chip gap: translators

A translator reads x86 instructions and produces ARM64 instructions that do the same thing. Apple's [Rosetta 2](https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment) is the one most people have met, and the others work on the same principle:[^translators]

| Translator | Where you meet it | When it translates | What stands out |
| --- | --- | --- | --- |
| <span class="lg lg-qemu" aria-hidden="true"></span>[QEMU](https://www.qemu.org/docs/master/user/main.html) user mode | Any Linux; the general-purpose fallback | As it runs ([JIT](https://en.wikipedia.org/wiki/Just-in-time_compilation)) | Handles many architectures in both directions, so it's flexible rather than fast |
| <img class="lg" src="/logos/box64.png" alt="" width="64" height="64">[box64](https://github.com/ptitSeb/box64) | <span class="lg lg-raspberrypi" aria-hidden="true"></span>Raspberry Pi, <span class="lg lg-android" aria-hidden="true"></span>Android apps like <img class="lg" src="/logos/winlator.png" alt="" width="64" height="64">[Winlator](https://github.com/brunodev85/winlator), ARM handhelds | As it runs (JIT), with a slower interpreter as a fallback | Calls native ARM64 libraries wherever it can |
| <img class="lg" src="/logos/fex.png" alt="" width="64" height="64">[FEX](https://fex-emu.com/) | Valve's [Steam Frame](https://www.gamingonlinux.com/2025/12/valve-have-been-funding-fex-to-get-x86-games-on-arm-linux/), <span class="lg lg-asahilinux" aria-hidden="true"></span>[Fedora Asahi Remix](https://asahilinux.org/fedora/) on Apple silicon Macs | As it runs (JIT) | Uses an x86 root filesystem for most libraries, and forwards some (OpenGL, Vulkan) to native ones |
| <span class="lg lg-apple" aria-hidden="true"></span>Rosetta 2 | Macs with Apple silicon | Mostly [ahead of time](https://en.wikipedia.org/wiki/Ahead-of-time_compilation), when an app is first launched; JIT for code the app writes while running | Translates the whole process, including every library it loads; native and translated code never mix |
| [Prism](https://learn.microsoft.com/en-us/windows/arm/apps-on-arm-x86-emulation) | Windows 11 on ARM laptops | As it runs (JIT), caching translated code for the next run | Built into Windows; translates x86 and x64 apps |

[^translators]: Sources for the table: QEMU's [translator documentation](https://qemu.readthedocs.io/en/master/devel/tcg.html) ("When it first encounters a piece of code, it converts it to the host instruction set"). The [box64 README](https://github.com/ptitSeb/box64/blob/main/README.md) (its DynaRec is "5-10x faster than the interpreter alone", and it "leverages native system libraries"), and the [Winlator README](https://github.com/brunodev85/winlator/blob/main/README.md) (it runs Windows apps "with Wine and Box86/Box64"). The [FEX README](https://github.com/FEX-Emu/FEX/blob/main/Readme.md) (it can forward "API calls to host system libraries like OpenGL or Vulkan"), Fedora's [FEX change page](https://www.fedoraproject.org/wiki/Changes/FEX) (Fedora Asahi Remix, and a root filesystem that provides "core system libraries"), and [GamingOnLinux](https://www.gamingonlinux.com/2025/12/valve-have-been-funding-fex-to-get-x86-games-on-arm-linux/) on Valve funding FEX for the Steam Frame. Apple's [Rosetta documentation](https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment) (it translates before launching the app, handles apps "that contain just-in-time (JIT) compilers", and "applies to an entire process"). Microsoft's [emulation documentation](https://learn.microsoft.com/en-us/windows/arm/apps-on-arm-x86-emulation) ("just-in-time compiling blocks of x86 instructions", and "A service caches these translated blocks").

Translating as the program runs works for any code, including code the program writes for itself while running, but the program waits while each new piece is translated. Translating ahead of time does that work once, at launch, and has time to produce better code, but it can't see code that doesn't exist yet. That's why Rosetta 2 keeps a JIT as well.

On Linux, the kernel can call a translator for you. A feature called [`binfmt_misc`](https://docs.kernel.org/admin-guide/binfmt-misc.html) recognises an x86 program by its first bytes and hands it to box64, FEX or QEMU, so you can type `./game` and not notice.

### The libraries problem

Translating the program's own instructions isn't enough. The program also calls libraries (`libc`, X11, Vulkan, the GPU driver) and those calls expect x86 code on the other side. A translator has two answers, and the main difference between box64 and FEX is which one they lean on:

<figure class="widget wide sx-cl" data-widget="libcall">
  <figcaption><strong>Two ways to answer a library call.</strong> An x86 program, already translated, calls into the Vulkan library. Red boxes run translated x86 code, blue boxes run native ARM64 code.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How"><button data-how="wrap" aria-pressed="true">wrap the native library</button><button data-how="copy" aria-pressed="false">bring an x86 copy</button></span>
  </div>
  <svg viewBox="0 0 640 190" role="img" aria-label="An x86 program's library call goes either through a thunk to the native ARM64 library, or into a translated x86 copy of the library"></svg>
  <p class="sx-note" aria-live="polite">&nbsp;</p>
</figure>

The glue in the wrapping path is called a *[thunk](https://en.wikipedia.org/wiki/Thunk)*. x86-64 and ARM64 disagree on where a function's arguments go (which [registers](https://en.wikipedia.org/wiki/Processor_register), in what order: the [calling convention](https://en.wikipedia.org/wiki/Calling_convention)), so the thunk moves them across and calls the native function. box64 leans on wrapping. FEX mostly brings copies, and wraps a few libraries such as OpenGL and Vulkan.

<details class="detour">
<summary>Detour: why translating x86 is harder than it sounds</summary>

Turning one instruction into another is the easy part. The hard parts are elsewhere:

- **[Memory ordering](https://en.wikipedia.org/wiki/Memory_ordering).** When several [threads](https://en.wikipedia.org/wiki/Thread_(computing)) share memory, x86 guarantees that other cores see writes in roughly the order they happened. ARM64 makes weaker promises. A translator has to add extra ordering instructions to multithreaded code, which costs speed, or guess where they're unnecessary, which costs correctness. Apple's chips have an optional x86-style ordering mode, which, in the words of the Linux patch that adds support for it, lets x86 emulators "simplify their load/store handling, greatly increasing performance".[^tso]
- **Self-modifying and generated code.** Programs that write code at run time, like JavaScript engines and many [game protections](https://en.wikipedia.org/wiki/Digital_rights_management), invalidate the translation they wrote over.
- **New instructions.** x86 keeps growing ([AVX](https://en.wikipedia.org/wiki/Advanced_Vector_Extensions), [AVX-512](https://en.wikipedia.org/wiki/AVX-512)…). An instruction the translator hasn't learned yet ends the program. Rosetta 2, for one, [translates AVX and AVX2 but not AVX-512](https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment).

[^tso]: The patch is [arm64: Support the TSO memory model](https://lore.kernel.org/lkml/20240411-tso-v1-4-754f11abfbff@marcan.st/) (2024). On the cost side, the [FEX README](https://github.com/FEX-Emu/FEX/blob/main/Readme.md) lets you speed up a game "by skipping costly memory model emulation".

</details>

## The size gap: WoW64

A 64-bit Windows can still run 32-bit programs, thanks to a layer Microsoft calls [WoW64](https://learn.microsoft.com/en-us/windows/win32/winprog64/running-32-bit-applications), "Windows 32-bit on Windows 64-bit". A 32-bit program uses 4-byte [pointers](https://en.wikipedia.org/wiki/Pointer_(computer_programming)) and lays out its structures for them. WoW64 sits between it and the 64-bit system DLLs, and converts each call: widening pointers, rearranging structures, and passing the call on.

Notice what WoW64 does *not* do: it converts calls, not instructions. On an x86-64 PC, the processor can run 32-bit x86 code itself. On an ARM64 machine running an x86-64 Wine, like my Thor, every layer in the process is x86 code that needs translating:

<figure class="widget wide sx-cl" data-widget="callsplit">
  <figcaption><strong>Calls go down, instructions go sideways.</strong> A 32-bit Windows program running in Wine. WoW64 converts its calls on the way down; the instructions of all three layers go to the CPU, through a translator when the CPU isn't x86.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="CPU"><button data-cpu="x86" aria-pressed="false">x86-64 PC</button><button data-cpu="arm" aria-pressed="true">ARM64 machine</button></span>
  </div>
  <svg viewBox="0 0 600 370" role="img" aria-label="Inside one Wine process, calls flow from the 32-bit program through WoW64 to 64-bit Wine DLLs; instructions from all three go to the CPU, through a translator on ARM64"></svg>
  <p class="sx-note" aria-live="polite">&nbsp;</p>
</figure>

The proper names for the two jobs are the *[ABI](https://en.wikipedia.org/wiki/Application_binary_interface)* (application binary interface: pointer sizes, structure layouts, how arguments are passed) and the *instruction set*. WoW64 converts the ABI. Translators convert the instruction set.

Wine used to handle 32-bit programs differently: they ran inside a 32-bit Linux process, which needed 32-bit versions of every Linux library Wine used. Wine 9.0 (January 2024) added a new WoW64 mode that runs them on a purely 64-bit Linux system, and Wine 11.0 (January 2026) declared it fully supported.[^winewow64] That matters more every year: macOS stopped running 32-bit apps with Catalina,[^mac32] and Linux distributions keep trying to stop shipping 32-bit x86 packages.[^distro32]

[^winewow64]: [Wine 9.0 release notes](https://github.com/wine-mirror/wine/blob/wine-9.0/ANNOUNCE.md): "it is possible to run 32-bit Windows applications on a purely 64-bit Unix installation. This is called the _new WoW64 mode_". [Wine 11.0 release notes](https://github.com/wine-mirror/wine/blob/wine-11.0/ANNOUNCE.md): the new mode "is considered fully supported, and essentially has feature parity with the old WoW64 mode".

[^mac32]: Apple's [support article](https://support.apple.com/en-us/103076): "Starting with macOS Catalina 10.15, 32-bit apps are no longer compatible with macOS." The Wine 9.0 notes say the new WoW64 mode "finally allows 32-bit applications to run on recent macOS versions".

[^distro32]: Ubuntu [announced in 2019](https://discourse.ubuntu.com/t/intel-32bit-packages-on-ubuntu-from-19-10-onwards/11263) that 19.10 would drop i386, then changed its plan after "feedback this weekend from gamers, Ubuntu Studio, and the WINE community". Fedora's 2025 proposal to drop i686 was [withdrawn](https://www.phoronix.com/news/Fedora-44-To-Keep-x86-32-bit) after opposition.

Converting calls and translating instructions still meet in one place. WoW64 has a slot for a "CPU part" that runs the 32-bit code. On an x86-64 PC that part is `wow64cpu.dll`, and the processor runs the code itself. On Windows on ARM the same slot holds `xtajit.dll`, Microsoft's x86 emulator. Wine's new WoW64 mode keeps that slot too, so an ARM64 Wine can put box64 or FEX there (more on that in the detour below).[^wowcpu]

[^wowcpu]: Microsoft's [WOW64 implementation details](https://learn.microsoft.com/en-us/windows/win32/winprog64/wow64-implementation-details) list the DLLs that make up WoW64: "(x64 only) `Wow64Cpu.dll` provides support for running x86 programs on x64" and "(ARM64 only) `xtajit.dll` contains the x86 software emulator". On the Wine side, the [Hangover README](https://github.com/AndreRH/hangover/blob/master/README.md) lets you pick the 32-bit "emulator dll": "`wow64cpu.dll` for \"native\" i386 mode on x86_64", "`libwow64fex.dll` for i386 emulation (FEX)" or "`wowbox64.dll` for i386 emulation (Box64)".

<details class="detour">
<summary>Detour: mixing native and translated code in one process</summary>

The cleanest stack translates only what has to be translated. Two efforts push in that direction:

- **[ARM64EC](https://learn.microsoft.com/en-us/windows/arm/arm64ec)** on [Windows on ARM](https://learn.microsoft.com/en-us/windows/arm/overview) is an ABI that makes native ARM64 code call-compatible with emulated x64 code. One process can hold both, so an app (or a plugin host) can move to native code one DLL at a time while the rest stays emulated.
- **ARM64 Wine with a translator inside.** Instead of translating an x86-64 Wine, run Wine as a native ARM64 program and load the translator inside it as a DLL: FEX for 64-bit programs, box64 or FEX for 32-bit ones. Only the program's own code (and, for a 32-bit program, Wine's 32-bit DLLs) is translated, and Wine's calls into Linux run natively. The [Hangover](https://github.com/AndreRH/hangover) project packages this approach.[^hangover]

<figure class="widget wide sx-cl sx-cl-ip" data-widget="inproc" data-logos="/logos/">
  <figcaption><strong>One process, two kinds of code.</strong> Red rows are x86 code, which the translator turns into ARM64 as it runs. Blue rows are native ARM64 code, which the CPU runs directly. The grey arrow is one call from the Windows program down to Linux, and the dashed line marks where that call leaves x86 code. Compare Wine run whole under box64 with an ARM64 Wine that loads the translator as a DLL.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Setup"><button data-ipmode="thor" aria-pressed="false">x86-64 Wine under box64</button><button data-ipmode="ec" aria-pressed="true">ARM64 Wine, 64-bit program</button><button data-ipmode="wow" aria-pressed="false">ARM64 Wine, 32-bit program</button></span>
  </div>
  <svg viewBox="0 0 640 400" role="img" aria-label="The rows of code inside one Wine process, marked as translated x86 code or native ARM64 code, with a translator beside them and one call going down to the Linux kernel"></svg>
  <p class="sx-note" aria-live="polite">&nbsp;</p>
</figure>

[^hangover]: The [Hangover README](https://github.com/AndreRH/hangover/blob/master/README.md): "we break out of emulation at the win32 syscall or wine unix call level", with FEX and Box64 as the emulators. The [Wine 10.0 release notes](https://github.com/wine-mirror/wine/blob/wine-10.0/ANNOUNCE.md) describe the interface that makes it possible: "all of the Wine code" runs natively, "with only the application's x86-64 code requiring emulation".

</details>

## Worked example: a Windows desktop on a Linux handheld

Back to my Thor. Here's its stack, in the order the first figure draws it. The three coloured rows are the ones that close the three gaps:

| Layer | Gap it closes |
| --- | --- |
| Windows XP's `explorer.exe`, a 32-bit program | (the program) |
| WoW64, inside Wine | <span class="gap g-size">Size</span> |
| <span class="lg lg-wine" aria-hidden="true"></span>Wine 11, patched by win4wine, built for x86-64 Linux | <span class="gap g-os">OS</span> |
| <img class="lg" src="/logos/box64.png" alt="" width="64" height="64">box64, a private copy | <span class="gap g-chip">Chip</span> |
| x86-64 libraries from a <span class="lg lg-debian" aria-hidden="true"></span>[Debian](https://www.debian.org/) system image, plus wrapped ARM64 ones | Support |
| [labwc](https://github.com/labwc/labwc) (a Wayland compositor) and <span class="lg lg-wayland" aria-hidden="true"></span>[Xwayland](https://wayland.freedesktop.org/xserver.html) | Support: a screen to draw on |
| [ArmadaOS](https://github.com/armada-os/armada), a <span class="lg lg-fedora" aria-hidden="true"></span>[Fedora](https://fedoraproject.org/)-based Linux, on a <span class="lg lg-snapdragon" aria-hidden="true"></span>Snapdragon 8 Gen 2 | (the machine) |

Two things make it more than "an app in Wine".

**It's the shell, not an app.** Wine normally hosts programs inside your Linux desktop. win4wine patches Wine ([381 patches](https://github.com/mikuta0407/win4wine/tree/master/wine/patches) as of December 2026) so that a real Windows `explorer.exe` can *be* the desktop: own the taskbar, the tray and the Start menu, and log the whole session off. Its documentation covers how.

**The first translator failed.** ArmadaOS already ships FEX as its system-wide translator, registered through `binfmt_misc`. Under FEX, 64-bit Wine started fine, but the prefix's folder of 32-bit DLLs never filled in, and every 32-bit program failed. The suspected cause is the moment a 64-bit x86 process switches into 32-bit code, where the chip gap and the size gap meet. A private copy of box64 ran the same Wine build, once its library path was set. That doesn't prove FEX can't do it in general, only that this combination didn't.[^handoff]

[^handoff]: From the [handoff notes](https://github.com/tslmy/thor-win4wine/blob/main/HANDOFF.md) of my port, which record each experiment.

## When it breaks: which layer?

Once you know the layers, a crash log usually says which one gave up. A line of raw [hex](https://en.wikipedia.org/wiki/Hexadecimal) bytes is an *[opcode](https://en.wikipedia.org/wiki/Opcode)*, the encoding of one CPU instruction, so it points at the translator. A line naming a DLL and a function points at Wine. Try sorting these (made-up lines, in the usual shape):

<figure class="widget wide sx-cl" data-widget="whichlayer">
  <figcaption><strong>Which layer gave up?</strong> Pick the layer for each message or symptom.</figcaption>
  <div class="sx-cl-quiz"></div>
</figure>

A few rules of thumb:

- **Hex bytes, "opcode", "[dynarec](https://en.wikipedia.org/wiki/Dynamic_recompilation)":** the translator.
- **DLL and function names, `fixme:`, `err:module:`:** Wine, or something missing from the prefix.
- **A missing [`.so`](https://en.wikipedia.org/wiki/Shared_library) file:** the libraries the translated code expects.
- **64-bit works, 32-bit doesn't:** WoW64, where the size gap meets the others.
- **Runs, but draws wrong:** the graphics layer (DXVK, VKD3D-Proton) or the GPU driver under it.

## What it adds up to

Running Windows software somewhere else is never one piece of magic. It's three questions, each with its own answer:

- **Is the chip different?** Then a translator turns instructions into the machine's own.
- **Is the OS different?** Then something answers the program's calls: a reimplementation like Wine, or the real OS in a VM.
- **Is the program 32-bit on a 64-bit system?** Then WoW64 converts its calls.

Every layer in this space answers one of those questions, and the interesting ones answer it with less translation than before.
