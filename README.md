# ColorTogether

ColorTogether is a website that brings people far away from eachother, together. Draw together in real time. Create a room, send the invite link to a far away friend, and doodle on the same canvas, watching each other's strokes and cursors move live.

**Live Demo:** [ColorTogether](https://myxghty.github.io/artworkout/)


## Features

- Private rooms with codes, create a room and get a 6-character code like `K7MQ2P`, or join one
- Invite links helps the other person join your room
- Live drawing: other people's strokes appear *while* they draw, not after
- You get to pick your own username to be displayed to others
- Colour picker: 10 preset colours plus a full colour wheel with hex code, RGB, saturation and brightness sliders
- Different brush sizes and eraser
- Undo and redo: `Ctrl + Z` / `Ctrl + Shift + Z`, or the arrow buttons on the UI
- Save as PNG to downaload your masterpiece
- Background Lofi music to get you relaxing
- Works with mouse and touch, on any screen size

## How to use

1. Open the site, type your name (optional) and click Create a room.
2. Click Copy invite link to send it to a friend.
3. Draw! Pick colours from the dots or the rainbow wheel, and press the music button for music.
4. Press Save as PNG to keep your masterpiece.

## How it works

- Everything is plain HTML, CSS and JavaScript, with no frameworks or build step.
- Firebase Realtime Database syncs the room. Each stroke is saved under `rooms/<CODE>/strokes`.
- When you put the pen down, a stroke is created straight away. While you draw, new points are sent in small batches 20 times a second, so others see it live.
- Points are stored as fractions of the canvas, not pixels, so a drawing lines up the same on a phone and a laptop.
- Cursors and the online list use Firebase's `onDisconnect`, so you disappear automatically when you close the tab.

## Run it yourself

1. Create a project in the [Firebase console](https://console.firebase.google.com/) and add a Realtime Database.
2. Add a web app in Project settings and paste its config into `js/config.js`.
3. Paste the rules below into Realtime Database -> Rules and click Publish.
4. Open `index.html` with a local server. Opening the file directly won't work, because it uses JavaScript modules.

<details>
<summary>Database rules</summary>

```json
{
  "rules": {
    "rooms": {
      "$room": {
        ".read": "$room.matches(/^[A-Z2-9]{6}$/)",
        "strokes": {
          ".write": "$room.matches(/^[A-Z2-9]{6}$/)",
          "$stroke": {
            ".validate": "newData.hasChildren(['points', 'color', 'size'])",
            "color": { ".validate": "newData.isString() && newData.val().length <= 9" },
            "size": { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 60" },
            "points": { ".validate": "newData.hasChildren()" },
            "$other": { ".validate": false }
          }
        },
        "users": {
          "$uid": {
            ".write": "$room.matches(/^[A-Z2-9]{6}$/)",
            ".validate": "newData.isBoolean()"
          }
        },
        "cursors": {
          "$uid": {
            ".write": "$room.matches(/^[A-Z2-9]{6}$/)",
            ".validate": "newData.hasChildren(['x', 'y', 'name', 'color'])",
            "x": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1" },
            "y": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1" },
            "name": { ".validate": "newData.isString() && newData.val().length <= 20" },
            "color": { ".validate": "newData.isString() && newData.val().length <= 9" },
            "$other": { ".validate": false }
          }
        }
      }
    }
  }
}
```

The Firebase config in `js/config.js` is meant to be public. These rules are what protect the database: they only allow valid room codes and correctly shaped data.

</details>

## Credits

- Music: lofi tracks from [Pixabay](https://pixabay.com/music/) by ZephiraMusic, MondaMusic, Sub_Clair and VelarioMusic
- Built with the help of AI on graphics and debugging

Made by [Shesanth](https://github.com/myxghty)
