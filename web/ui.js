'use strict';
(()=>{
 const icons={
    gomoku:'M3 3H21V21H3ZM9 3V21M15 3V21M3 9H21M3 15H21 M6 9a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 15a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
    mines:'M3 6Q3 4 5 4H19Q21 4 21 6V19Q21 21 19 21H5Q3 21 3 19ZM3 12H21M12 4V21M6 9L7.5 7L9 9M16.5 14V18.5M16.5 14L19 15.5L16.5 16.5',
    closet:'M6 4l4-2q2 5 4 0l4 2 4 6-4 2-1-2v11H7V10l-1 2-4-2Z',
    yarn:'M17.5 16.5C21 12 19 3 11 3A8.5 8.5 0 1 0 16 18C19 15 20 22 23 19M4 6Q13 9 16 18M7 4Q16 8 18 15M3 14Q6 11 9 10M6 18Q8 14 12 13M11 19Q11 17 14 15',
    laser:'M3 17l4 4 10-10-4-4ZM10 10l4 4M17 7l1-1m-5-2V2m7 8h2M21 2l1 1',
    box:'M3 10v8l9 4 9-4v-8m-9 3v9M3 7l9 4 9-4-9-4ZM3 7l-2 4 9 4 2-4 2 4 9-4-2-4',
    mini:'M5 12h14',
    guandan:'M5 5V3h14v2M3 8h18v12H3zM12 11c-2.7-3-6 1-3 3l3 3 3-3c3-2-.3-6-3-3Z',
    games:'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM7 7h.7m8.6 0h.7m-5.4 5h.8M7 17h.7m8.6 0h.7',
    size:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M4 4l6 6m10-6-6 6M4 20l6-6m10 6-6-6',
    show:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    next:'M6 5l10 7L6 19ZM19 5v14',
    swap:'M3 8h16l-4-4m4 12H3l4 4M3 8l4-4m12 12-4 4',
    play:'M8 5l12 7-12 7z',pause:'M7 5h3v14H7zm8 0h3v14h-3z',
    dance:'M9 17V6l11-2v11M9 9l11-2M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0m11-2a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
    close:'M6 6l12 12M18 6 6 18',right:'M9 5l7 7-7 7',back:'M19 12H5m6-6-6 6 6 6',
    race:'M10 6l9-2q2-.5 2 2l2 12q0 1-1.5 1.5l-9 2q-1.5.5-2-1L8 8q-.5-1.5 2-2ZM7 17l-5-1 2-13 10 1M15 9l-2 4 3 3 2-4Z',
    check:'M5 12l4 4L19 6',star:'M12 3l2.8 5.8L21 10l-4.5 4.3L17.6 21 12 18 6.4 21l1.1-6.7L3 10l6.2-1.2z',
    prefs:'M9 4l1-2h4l1 2 3 2 3 .4 1 4-2 2v2l1 3-3 3-3-1-3 1-3 1-3-2-2-2 1-3v-3L3 8l2-3 3 .5ZM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
    more:'M5 12h.4m6.4 0h.4m6.4 0h.4',exit:'M12 3v9M7 5a9 9 0 1 0 10 0',
    hide:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M3 3l18 18',
    privacy:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
    top:'M8 4h8l-1 6 4 4H5l4-4zM12 14v7',
    through:'M5 3l15 10-7 1-3 7zM17 3v4m-2-2h4',
    mirror:'M12 3v18M8 6l-6 11h6zM16 6l6 11h-6z',
    bubbles:'M3 10a9 7 0 0 1 18 0c0 5-5 7-10 7l-5 4v-6q-3-2-3-5M8 10h.2m3.6 0h.2m3.6 0h.2',
    reset:'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    restart:'M5 9a8 8 0 1 1 0 6M4 4v6h6',
    link:'M7 17 18 6M7 6h11v11',
    source:'M9 21c0-3 1-4 0-5-5-.6-6-4-6-7q0-2 2-4V2l4 2h6l4-2v3q2 2 2 4c0 3-1 6-6 7-1 1 0 2 0 5M9 19q-4 1-5-2l-2-1',

    general:'M3 10 12 3l9 7v10H3zM9 20v-6h6v6',
    cats:'M3 12L4 3l5 4h6l5-4 1 9q2 9-9 9T3 12M8 12v1m8-1v1m-6 3q2 2 4 0',
    input:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    desktop:'M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 17v4M8 21h8',
    timer:'M12 8v5l4 2M12 3a9 9 0 1 1-6.4 2.6M2 3v5h5',
    update:'M12 17V3m0 0L7 8m5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    dj:'M3 10v4M7 6v12M12 2v20m5-15v10m4-7v4',
    game:'M6 6h12q3 0 4 12q0 3-3 1l-3-3H8l-3 3q-3 2-3-1Q3 6 6 6ZM6 11h4M8 9v4m8-1h.1m2-2h.1',
 };
 const icon=id=>{
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',icons[id]);svg.append(p);return svg
 };

 const modes=[['desk','键盘鼠标','input'],['game','游戏手柄','game'],['dj','音乐律动','dj']];
 window.PawUI={icon,modes}
})();
