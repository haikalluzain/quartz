package main

import (
	"embed"

	"log"

	"quartz/internal/security"
	"quartz/internal/service"
	wailstransport "quartz/internal/transport/wails"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Wails uses Go's `embed` package to embed the frontend files into the binary.
// Any files in the frontend/dist folder will be embedded into the binary and
// made available to the frontend.
// See https://pkg.go.dev/embed for more information.

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	keyringService := security.NewKeyringService()
	connManager := service.NewConnectionManager(keyringService, nil)
	defer func() {
		if err := connManager.CloseAll(); err != nil {
			log.Printf("warning: error closing database connections on exit: %v", err)
		}
	}()

	dbService := wailstransport.NewDatabaseService(connManager)

	app := application.New(application.Options{
		Name:        "Quartz",
		Description: "High-performance, lightweight database management studio",
		Services: []application.Service{
			application.NewService(dbService),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	// Create a new window with the necessary options.
	// 'Title' is the title of the window.
	// 'Mac' options tailor the window when running on macOS.
	// 'BackgroundColour' is the background colour of the window.
	// 'URL' is the URL that will be loaded into the webview.
	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:  "Quartz Database Studio",
		Width:  1200,
		Height: 800,
		Mac: application.MacWindow{
			Backdrop:                application.MacBackdropTranslucent,
			TitleBar:                application.MacTitleBarHidden,
			InvisibleTitleBarHeight: 40,
		},
		BackgroundColour: application.NewRGB(20, 20, 19),
		URL:              "/",
	})

	window.RegisterHook(events.Common.WindowShow, func(e *application.WindowEvent) {
		setupTrafficLights(window.NativeWindow(), 10.0, 12.5, 40.0)
	})
	window.RegisterHook(events.Common.WindowFocus, func(e *application.WindowEvent) {
		setupTrafficLights(window.NativeWindow(), 10.0, 12.5, 40.0)
	})

	// Run the application. This blocks until the application has been exited.
	err := app.Run()

	// If an error occurred while running the application, log it and exit.
	if err != nil {
		log.Fatal(err)
	}
}
