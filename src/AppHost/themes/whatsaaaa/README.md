# The whatsaaaa login theme

Keycloak's login pages in the [Whatsaaaa design system](https://github.com/whatsaaaa/design-system).
It is a child of `keycloak.v2`, Keycloak 26's login theme on PatternFly 5, and adds stylesheets
only: every page, message and script stays Keycloak's, so a Keycloak update brings its fixes along.

| Path | What |
| --- | --- |
| `login/theme.properties` | the parent theme and the stylesheets, in the order they load |
| `login/resources/css/whatsaaaa.css` | the design system's tokens mapped onto PatternFly's variables, and the parts drawn as the design system's specs say |
| `login/resources/design-system/` | files copied from `@whatsaaaa/design-system`: tokens, fonts, icons, the mark and the licenses. `VERSION` says which release |
| `login/resources/img/favicon.ico` | the design system's favicon, copied with them |
| `refresh-design-system.sh` | copies those files again from the published package |

The AppHost mounts this folder into the Keycloak container, and the realm file selects the theme
with `"loginTheme": "whatsaaaa"`. Keycloak in development mode does not cache themes: a change to
the stylesheet shows on the next reload of the page.

## Updating the design system

Never edit the copied files. Copy them again, from the version in `VERSION` or a new one:

```sh
./refresh-design-system.sh 1.10.0
```

It needs npm, and nothing in the demo builds them.
