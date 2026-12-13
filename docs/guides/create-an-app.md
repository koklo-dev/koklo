# Create an app for the catalog

A Koklo app is a small web project, with a file that says what it asks for. The same rules apply to everyone, Koklo
included. This standard follows the `FinCatalogueCreer` board; it is built in sprint 14.

## 1. Start from the template

```bash
npm create koklo-app@latest my-app
```

The template contains an app, a widget and Koklo's components, already in the right colors.

## 2. Say what it asks for, in `koklo-app.json`

```json
{
  "name": "Analytics",
  "version": "1.2.0",
  "permissions": ["project.read", "environments.read"],
  "connections": ["google-analytics"],
  "entry": {
    "app": "src/App.tsx",
    "widget": "src/Widget.tsx"
  }
}
```

Permissions come from a fixed list, the same one used for agents. Access to external tools goes through Koklo's
connections: the app never sees the keys.

## 3. Try it on your desktop

```bash
npm run dev
```

It appears on your desktop, marked "En essai" (on trial). Nobody else sees it.

## 4. Submit it to the catalog

The Koklo team reviews the requested permissions and the code before publishing it. The app runs in an isolated
frame and talks to Koklo only through `@koklo/app-sdk`, which calls only the permitted operations.
