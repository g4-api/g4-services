using G4.Services.Domain.V4.Recordings;

using Microsoft.VisualStudio.TestTools.UnitTesting;

using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;

namespace G4.Services.UnitTests.Recordings;

[TestClass]
[TestCategory("SwingRecording")]
[TestCategory("UnitTest")]
public sealed class SwingRecordingTests
{
    // Stands for the locator that the recorder sends for the control of an event.
    private const string ControlLocator = "//JTextField[@name='user']";

    [TestMethod(DisplayName = "Verify that every event of the Swing recorder becomes the rule and the argument its plugin reads.")]
    #region *** Data Set ***
    [DataRow("InvokeClick", "{}", "InvokeClick", null)]
    [DataRow("InvokeDoubleClick", "{}", "InvokeDoubleClick", null)]
    [DataRow(
        "SendKeys",
        """
        {
            "text": "anna",
            "clear": false
        }
        """,
        "SendKeys",
        "{{$ --Keys:anna}}"
    )]
    [DataRow(
        "SendKeys",
        """
        {
            "text": "anna",
            "clear": true
        }
        """,
        "SendKeys",
        "{{$ --Keys:anna --Clear}}"
    )]
    [DataRow(
        "SendKeys",
        """
        {
            "text": "***",
            "clear": true,
            "isRedacted": true
        }
        """,
        "SendKeys",
        "{{$ --Keys:*** --Clear}}"
    )]
    [DataRow(
        "SendKeys",
        """
        {
            "text": "",
            "clear": true
        }
        """,
        "ClearElementContent",
        null
    )]
    [DataRow(
        "SendKeys",
        """
        {
            "text": "s",
            "modifiers": [
                "Control",
                "Shift"
            ]
        }
        """,
        "SendKeys",
        """{{$ --Keys:s --Modifier:["Control","Shift"]}}"""
    )]
    [DataRow(
        "SendKeyboardKey",
        """
        {
            "key": "Enter"
        }
        """,
        "SendKeyboardKey",
        "{{$ --Key:Enter}}"
    )]
    [DataRow(
        "SelectSwingMenu",
        """
        {
            "path": [
                "File",
                "Export"
            ],
            "isContextMenu": false
        }
        """,
        "SelectSwingMenu",
        """{{$ --Path:["File","Export"]}}"""
    )]
    [DataRow(
        "SelectSwingMenu",
        """
        {
            "path": [
                "Delete"
            ],
            "isContextMenu": true
        }
        """,
        "SelectSwingMenu",
        """{{$ --Path:["Delete"] --ContextMenu}}"""
    )]
    [DataRow(
        "SetSwingCell",
        """
        {
            "column": "Quantity",
            "where": {
                "Order": "1003"
            },
            "value": "12"
        }
        """,
        "SetSwingCell",
        """{{$ --Where:{"Order":"1003"} --Column:Quantity --Value:12}}"""
    )]
    [DataRow(
        "SetSwingCell",
        """
        {
            "column": "Quantity",
            "row": 4,
            "value": ""
        }
        """,
        "SetSwingCell",
        "{{$ --Row:4 --Column:Quantity}}"
    )]
    [DataRow(
        "SetSwingProperty",
        """
        {
            "name": "value",
            "value": 70
        }
        """,
        "SetSwingProperty",
        "{{$ --Name:value --Value:70}}"
    )]
    [DataRow(
        "InvokeSwingMethod",
        """
        {
            "method": "expandRow",
            "arguments": [
                2
            ]
        }
        """,
        "InvokeSwingMethod",
        "{{$ --Method:expandRow --Arguments:[2]}}"
    )]
    [DataRow(
        "InvokeSwingMethod",
        """
        {
            "method": "close",
            "arguments": []
        }
        """,
        "InvokeSwingMethod",
        "{{$ --Method:close}}"
    )]
    [DataRow(
        "SelectSwingFiles",
        """
        {
            "paths": [
                "C:\\data\\a.txt"
            ]
        }
        """,
        "SelectSwingFiles",
        @"{{$ --Paths:C:\data\a.txt}}"
    )]
    [DataRow(
        "SelectSwingFiles",
        """
        {
            "paths": [
                "C:\\a.txt",
                "C:\\b.txt"
            ]
        }
        """,
        "SelectSwingFiles",
        """{{$ --Paths:["C:\\a.txt","C:\\b.txt"]}}"""
    )]
    [DataRow(
        "InvokeSwingFuture",
        """
        {
            "anything": 1
        }
        """,
        "InvokeSwingFuture",
        null
    )]
    #endregion
    public void SwingRuleTest(
        string eventName,
        string value,
        string expectedPlugin,
        string expectedArgument
    )
    {
        // Act: convert one event.
        var rules = NewRules(eventName, value);

        // Assert: the rule addresses the control, which gives the rule its name, and the closing rule follows.
        Assert.HasCount(expected: 2, collection: rules);
        Assert.AreEqual(
            expected: expectedPlugin,
            actual: rules[0]["pluginName"].GetValue<string>()
        );
        Assert.AreEqual(
            expected: expectedArgument,
            actual: rules[0]["argument"]?.GetValue<string>()
        );
        Assert.AreEqual(expected: ControlLocator, actual: rules[0]["onElement"].GetValue<string>());
        Assert.AreEqual(
            expected: "User",
            actual: rules[0]["capabilities"]["elementName"].GetValue<string>()
        );
        Assert.AreEqual(
            expected: "CloseBrowser",
            actual: rules[1]["pluginName"].GetValue<string>()
        );
    }

    [TestMethod(DisplayName = "Verify that a cell text which the argument cannot carry travels as Base64, together with the texts of its row.")]
    public void SwingCellBase64Test()
    {
        // Act: convert a text that looks like another argument.
        const string value = """
            {
                "column": "Note",
                "where": {
                    "Order": "1003"
                },
                "value": "keep --Force:this"
            }
            """;
        var argument = NewRules(eventName: "SetSwingCell", value)[0]["argument"].GetValue<string>();

        // Assert: both texts are encoded, because one switch covers both.
        var where = Convert.ToBase64String(Encoding.UTF8.GetBytes("""{"Order":"1003"}"""));
        var text = Convert.ToBase64String(Encoding.UTF8.GetBytes("keep --Force:this"));
        Assert.AreEqual(
            expected: "{{$ --Where:" + where + " --Column:Note --Value:" + text + " --Base64}}",
            actual: argument
        );
    }

    // Converts one event of a Swing recorder and returns the rules of the only job.
    private static JsonObject[] NewRules(string eventName, string value)
    {
        // The path runs from the window to the trigger, so a builder that takes the first node picks the window.
        var model = new JsonObject
        {
            ["chain"] = new JsonObject
            {
                ["locator"] = ControlLocator,
                ["path"] = new JsonArray(
                    new JsonObject
                    {
                        ["name"] = "Orders",
                        ["controlType"] = "JFrame"
                    },
                    new JsonObject
                    {
                        ["name"] = "User",
                        ["controlType"] = "JTextField",
                        ["isTriggerElement"] = true
                    }
                )
            },
            ["event"] = eventName,
            ["machineName"] = "java-box",
            ["timestamp"] = 1,
            ["type"] = "Mouse",
            ["value"] = JsonNode.Parse(value)
        };
        var options = new RecorderModel
        {
            BaseUrl = "http://localhost:9959",
            DriverParameters = new Dictionary<string, object> { ["driver"] = "SwingDriver" }
        };
        var automation = AutomationBuilder.NewAutomation(
            authentication: new RecordingAuthenticationModel { Token = "" },
            captures: [new RecorderCapture(options, Events: [model])]
        );

        // The flow replays on the driver that the recording was made for.
        Assert.AreEqual(
            expected: "SwingDriver",
            actual: automation["driverParameters"]["driver"].GetValue<string>()
        );

        return [.. automation["stages"][0]["jobs"][0]["rules"].AsArray().Select(i => i.AsObject())];
    }
}
