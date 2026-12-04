// All game randomness (dice, card shuffles, turn order) goes through gameRandom().
// Online games install a seeded generator (window.seededRandom, see src/online.js) so
// every player's browser draws exactly the same numbers; otherwise it is Math.random.
function gameRandom() {
	return typeof window.seededRandom === "function" ? window.seededRandom() : Math.random();
}

function Game() {
	var die1;
	var die2;
	var areDiceRolled = false;

	var auctionQueue = [];
	var highestbidder;
	var highestbid;
	var currentbidder = 1;
	var auctionproperty;
	var startPlayers = 0; // how many players the game began with (rule set 3: a two-player online game has no auctions)
	var auctionCount = 0; // how many auctions were started (online: every browser counts the same, see window.liveAuction)

	this.rollDice = function() {
		die1 = Math.floor(gameRandom() * 6) + 1;
		die2 = Math.floor(gameRandom() * 6) + 1;
		areDiceRolled = true;
		if (typeof window.sfx === "function") window.sfx("dice");
	};

	this.resetDice = function() {
		areDiceRolled = false;
	};

	this.next = function() {
		if (!p.human && p.money < 0) {
			p.AI.payDebt();

			if (p.money < 0) {
				popup("<p>" + p.name + " is bankrupt. All of its assets will be turned over to " + player[p.creditor].name + ".</p>", game.bankruptcy);
			} else {
				roll();
			}
		} else if (areDiceRolled && doublecount === 0) {
			play();
		} else {
			roll();
		}
	};

	this.getDie = function(die) {
		if (die === 1) {

			return die1;
		} else {

			return die2;
		}

	};



	// Auction functions:



	var finalizeAuction = function() {
		var p = player[highestbidder];
		var sq = square[auctionproperty];

		if (highestbid > 0) {
			p.pay(highestbid, 0);
			sq.owner = highestbidder;
			addAlert(p.name + " bought " + sq.name + " for $" + highestbid + ".", "buy");
			fxAfterBuy(auctionproperty);
		} else if (window.liveAuction) {
			addAlert(sq.name + " was not sold.", "info");
		}

		for (var i = 1; i <= pcount; i++) {
			player[i].bidding = true;
		}

		$("#popupbackground").hide();
		$("#popupwrap").hide();

		if (!game.auction()) {
			play();
		}
	};

	this.setStartPlayers = function(n) { startPlayers = n; };

	this.addPropertyToAuctionQueue = function(propertyIndex) {
		auctionQueue.push(propertyIndex);
	};

	this.auction = function() {
		// Rule set 3, online only: with just two players an unbought property stays with the bank (no auction).
		// The local game has its own, simpler auction and is not touched.
		if (window.liveAuction && (window.GAME_RULES || 1) >= 3 && startPlayers === 2) {
			auctionQueue = [];
			return false;
		}

		if (auctionQueue.length === 0) {
			return false;
		}

		index = auctionQueue.shift();

		var s = square[index];

		if (s.price === 0 || s.owner !== 0) {
			return game.auction();
		}

		auctionproperty = index;
		highestbidder = 0;
		highestbid = 0;

		// Online play: a live auction. Anyone bids at any time, the server keeps the clock (src/liveAuction.js);
		// the engine only announces the start and later applies the bids and the end it is told about.
		if (window.liveAuction) {
			auctionCount++;
			window.liveAuction.open({ index: index, n: auctionCount, turn: turn });
			return true;
		}

		currentbidder = turn + 1;

		if (currentbidder > pcount) {
			currentbidder -= pcount;
		}

		popup("<div style='font-weight: bold; font-size: 16px; margin-bottom: 10px;'>Auction <span id='propertyname'></span></div><div>Highest Bid = $<span id='highestbid'></span> (<span id='highestbidder'></span>)</div><div><span id='currentbidder'></span>, it is your turn to bid.</div<div><input id='bid' title='Enter an amount to bid on " + s.name + ".' style='width: 291px;' /></div><div><input type='button' id='auctionbid' value='Bid' onclick='game.auctionBid();' title='Place your bid.' /><input type='button' id='auctionpass' value='Pass' title='Skip bidding this time.' onclick='game.auctionPass();' /><input type='button' id='auctionexit' value='Exit Auction' title='Stop bidding on " + s.name + " altogether.' onclick='if (confirm(\"Are you sure you want to stop bidding on this property altogether?\")) game.auctionExit();' /></div>", "blank");

		document.getElementById("propertyname").innerHTML = "<a href='javascript:void(0);' onmouseover='showdeed(" + auctionproperty + ");' onmouseout='hidedeed();' class='statscellcolor'>" + s.name + "</a>";
		document.getElementById("highestbid").innerHTML = "0";
		document.getElementById("highestbidder").innerHTML = "N/A";
		document.getElementById("currentbidder").innerHTML = player[currentbidder].name;
		document.getElementById("bid").onkeydown = function (e) {
			var key = 0;
			var isCtrl = false;
			var isShift = false;

			if (window.event) {
				key = window.event.keyCode;
				isCtrl = window.event.ctrlKey;
				isShift = window.event.shiftKey;
			} else if (e) {
				key = e.keyCode;
				isCtrl = e.ctrlKey;
				isShift = e.shiftKey;
			}

			if (isNaN(key)) {
				return true;
			}

			if (key === 13) {
				game.auctionBid();
				return false;
			}

			// Allow backspace, tab, delete, arrow keys, or if control was pressed, respectively.
			if (key === 8 || key === 9 || key === 46 || (key >= 35 && key <= 40) || isCtrl) {
				return true;
			}

			if (isShift) {
				return false;
			}

			// Only allow number keys.
			return (key >= 48 && key <= 57) || (key >= 96 && key <= 105);
		};

		document.getElementById("bid").onfocus = function () {
			this.style.color = "black";
			if (isNaN(this.value)) {
				this.value = "";
			}
		};

		updateMoney();

		if (!player[currentbidder].human) {
			currentbidder = turn; // auctionPass advances currentbidder.
			this.auctionPass();
		}
		return true;
	};

	this.auctionPass = function() {
		if (highestbidder === 0) {
			highestbidder = currentbidder;
		}

		while (true) {
			currentbidder++;

			if (currentbidder > pcount) {
				currentbidder -= pcount;
			}

			if (currentbidder == highestbidder) {
				finalizeAuction();
				return;
			} else if (player[currentbidder].bidding) {
				var p = player[currentbidder];

				if (!p.human) {
					var bid = p.AI.bid(auctionproperty, highestbid);

					if (bid === -1 || highestbid >= p.money) {
						p.bidding = false;

						window.alert(p.name + " exited the auction.");
						continue;

					} else if (bid === 0) {
						window.alert(p.name + " passed.");
						continue;

					} else if (bid > 0) {
						this.auctionBid(bid);
						window.alert(p.name + " bid $" + bid + ".");
						continue;
					}
					return;
				} else {
					break;
				}
			}

		}

		document.getElementById("currentbidder").innerHTML = player[currentbidder].name;
		document.getElementById("bid").value = "";
		document.getElementById("bid").style.color = "black";
	};

	this.auctionBid = function(bid) {
		bid = bid || parseInt(document.getElementById("bid").value, 10);

		if (bid === "" || bid === null) {
			document.getElementById("bid").value = "Please enter a bid.";
			document.getElementById("bid").style.color = "red";
		} else if (isNaN(bid)) {
			document.getElementById("bid").value = "Your bid must be a number.";
			document.getElementById("bid").style.color = "red";
		} else {

			if (bid > player[currentbidder].money) {
				document.getElementById("bid").value = "You don't have enough money to bid $" + bid + ".";
				document.getElementById("bid").style.color = "red";
			} else if (bid > highestbid) {
				highestbid = bid;
				document.getElementById("highestbid").innerHTML = parseInt(bid, 10);
				highestbidder = currentbidder;
				document.getElementById("highestbidder").innerHTML = player[highestbidder].name;

				document.getElementById("bid").focus();

				if (player[currentbidder].human) {
					this.auctionPass();
				}
			} else {
				document.getElementById("bid").value = "Your bid must be greater than highest bid. ($" + highestbid + ")";
				document.getElementById("bid").style.color = "red";
			}
		}
	};

	this.auctionExit = function() {
		player[currentbidder].bidding = false;
		this.auctionPass();
	};

	// Used by the live auction (online): a bid / the end, as decided by the server. The winner pays only if they still can
	// (everybody computes the same, so the property stays with the bank in every browser otherwise).
	this.liveAuctionBid = function(bidder, amount) {
		highestbidder = bidder;
		highestbid = amount;
	};

	this.liveAuctionEnd = function(winner, amount) {
		if (winner > 0 && player[winner] && amount > 0 && player[winner].money >= amount) {
			highestbidder = winner;
			highestbid = amount;
		} else {
			highestbidder = 0;
			highestbid = 0;
		}
		finalizeAuction();
	};

	this.getAuctionProperty = function() {
		return auctionproperty;
	};

	// Used by online play (src/onlineGame.js): whose turn it is to bid.
	this.getCurrentBidder = function() {
		return currentbidder;
	};



	// Trade functions:



	var currentInitiator;
	var currentRecipient;

	// Define event handlers:

	var tradeMoneyOnKeyDown = function (e) {
		var key = 0;
		var isCtrl = false;
		var isShift = false;

		if (window.event) {
			key = window.event.keyCode;
			isCtrl = window.event.ctrlKey;
			isShift = window.event.shiftKey;
		} else if (e) {
			key = e.keyCode;
			isCtrl = e.ctrlKey;
			isShift = e.shiftKey;
		}

		if (isNaN(key)) {
			return true;
		}

		if (key === 13) {
			return false;
		}

		// Allow backspace, tab, delete, arrow keys, or if control was pressed, respectively.
		if (key === 8 || key === 9 || key === 46 || (key >= 35 && key <= 40) || isCtrl) {
			return true;
		}

		if (isShift) {
			return false;
		}

		// Only allow number keys.
		return (key >= 48 && key <= 57) || (key >= 96 && key <= 105);
	};

	var tradeMoneyOnFocus = function () {
		this.style.color = "black";
		if (isNaN(this.value) || this.value === "0") {
			this.value = "";
		}
	};

	var tradeMoneyOnChange = function(e) {
		$("#proposetradebutton").show();
		$("#canceltradebutton").show();
		$("#accepttradebutton").hide();
		$("#rejecttradebutton").hide();

		var amount = this.value;

		if (isNaN(amount)) {
			this.value = "This value must be a number.";
			this.style.color = "red";
			return false;
		}

		amount = Math.round(amount) || 0;
		this.value = amount;

		if (amount < 0) {
			this.value = "This value must be greater than 0.";
			this.style.color = "red";
			return false;
		}

		return true;
	};

	document.getElementById("trade-leftp-money").onkeydown = tradeMoneyOnKeyDown;
	document.getElementById("trade-rightp-money").onkeydown = tradeMoneyOnKeyDown;
	document.getElementById("trade-leftp-money").onfocus = tradeMoneyOnFocus;
	document.getElementById("trade-rightp-money").onfocus = tradeMoneyOnFocus;
	document.getElementById("trade-leftp-money").onchange = tradeMoneyOnChange;
	document.getElementById("trade-rightp-money").onchange = tradeMoneyOnChange;

	var resetTrade = function(initiator, recipient, allowRecipientToBeChanged) {
		var currentSquare;
		var currentTableRow;
		var currentTableCell;
		var currentTableCellCheckbox;
		var nameSelect;
		var currentOption;
		var allGroupUninproved;
		var currentName;

		var tableRowOnClick = function(e) {
			var checkboxElement = this.firstChild.firstChild;

			if (checkboxElement !== e.srcElement) {
				checkboxElement.checked = !checkboxElement.checked;
			}

			$("#proposetradebutton").show();
			$("#canceltradebutton").show();
			$("#accepttradebutton").hide();
			$("#rejecttradebutton").hide();
		};

		var initiatorProperty = document.getElementById("trade-leftp-property");
		var recipientProperty = document.getElementById("trade-rightp-property");

		currentInitiator = initiator;
		currentRecipient = recipient;

		// Empty elements.
		while (initiatorProperty.lastChild) {
			initiatorProperty.removeChild(initiatorProperty.lastChild);
		}

		while (recipientProperty.lastChild) {
			recipientProperty.removeChild(recipientProperty.lastChild);
		}

		var initiatorSideTable = document.createElement("table");
		var recipientSideTable = document.createElement("table");


		for (var i = 0; i < 40; i++) {
			currentSquare = square[i];

			// A property cannot be traded if any properties in its group have been improved.
			// Such properties are still listed, but greyed out (see the "sell first" note).
			if (currentSquare.groupNumber === 0) {
				continue;
			}

			allGroupUninproved = true;
			var groupHouses = 0;
			var max = currentSquare.group.length;
			for (var j = 0; j < max; j++) {
				var gh = square[currentSquare.group[j]];
				groupHouses += gh.hotel ? 5 : gh.house;
			}
			if (groupHouses > 0) {
				allGroupUninproved = false;
			}
			var blocked = !allGroupUninproved;

			// Offered properties.
			if (currentSquare.owner === initiator.index) {
				currentTableRow = initiatorSideTable.appendChild(document.createElement("tr"));
				currentTableRow.onclick = tableRowOnClick;

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellcheckbox";
				currentTableCellCheckbox = currentTableCell.appendChild(document.createElement("input"));
				currentTableCellCheckbox.type = "checkbox";
				currentTableCellCheckbox.id = "tradeleftcheckbox" + i;
				currentTableCellCheckbox.title = "Check this box to include " + currentSquare.name + " in the trade.";

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellcolor";
				currentTableCell.style.backgroundColor = currentSquare.color;

				if (currentSquare.groupNumber == 1 || currentSquare.groupNumber == 2) {
					currentTableCell.style.borderColor = "grey";
				} else {
					currentTableCell.style.borderColor = currentSquare.color;
				}

				currentTableCell.propertyIndex = i;
				currentTableCell.onmouseover = function() {showdeed(this.propertyIndex);};
				currentTableCell.onmouseout = hidedeed;

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellname";
				if (currentSquare.mortgage) {
					currentTableCell.title = "Mortgaged";
					currentTableCell.style.color = "grey";
				}
				currentTableCell.textContent = currentSquare.name;

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellnote";
				currentTableCell.textContent = blocked ? (groupHouses + (groupHouses === 1 ? " house" : " houses") + " in set \u00b7 sell first") : (currentSquare.mortgage ? "Mortgaged" : "");
				if (blocked) {
					currentTableRow.onclick = null;
					currentTableRow.className = "trade-blocked";
					currentTableCellCheckbox.disabled = true;
				}

			// Requested properties.
			} else if (currentSquare.owner === recipient.index) {
				currentTableRow = recipientSideTable.appendChild(document.createElement("tr"));
				currentTableRow.onclick = tableRowOnClick;

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellcheckbox";
				currentTableCellCheckbox = currentTableCell.appendChild(document.createElement("input"));
				currentTableCellCheckbox.type = "checkbox";
				currentTableCellCheckbox.id = "traderightcheckbox" + i;
				currentTableCellCheckbox.title = "Check this box to include " + currentSquare.name + " in the trade.";

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellcolor";
				currentTableCell.style.backgroundColor = currentSquare.color;

				if (currentSquare.groupNumber == 1 || currentSquare.groupNumber == 2) {
					currentTableCell.style.borderColor = "grey";
				} else {
					currentTableCell.style.borderColor = currentSquare.color;
				}

				currentTableCell.propertyIndex = i;
				currentTableCell.onmouseover = function() {showdeed(this.propertyIndex);};
				currentTableCell.onmouseout = hidedeed;

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellname";
				if (currentSquare.mortgage) {
					currentTableCell.title = "Mortgaged";
					currentTableCell.style.color = "grey";
				}
				currentTableCell.textContent = currentSquare.name;

				currentTableCell = currentTableRow.appendChild(document.createElement("td"));
				currentTableCell.className = "propertycellnote";
				currentTableCell.textContent = blocked ? (groupHouses + (groupHouses === 1 ? " house" : " houses") + " in set \u00b7 sell first") : (currentSquare.mortgage ? "Mortgaged" : "");
				if (blocked) {
					currentTableRow.onclick = null;
					currentTableRow.className = "trade-blocked";
					currentTableCellCheckbox.disabled = true;
				}
			}
		}

		if (initiator.communityChestJailCard) {
			currentTableRow = initiatorSideTable.appendChild(document.createElement("tr"));
			currentTableRow.onclick = tableRowOnClick;

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcheckbox";
			currentTableCellCheckbox = currentTableCell.appendChild(document.createElement("input"));
			currentTableCellCheckbox.type = "checkbox";
			currentTableCellCheckbox.id = "tradeleftcheckbox40";
			currentTableCellCheckbox.title = "Check this box to include this Get Out of Jail Free Card in the trade.";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcolor";
			currentTableCell.style.backgroundColor = "white";
			currentTableCell.style.borderColor = "grey";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellname";

			currentTableCell.textContent = "Get Out of Jail Free Card";
		} else if (recipient.communityChestJailCard) {
			currentTableRow = recipientSideTable.appendChild(document.createElement("tr"));
			currentTableRow.onclick = tableRowOnClick;

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcheckbox";
			currentTableCellCheckbox = currentTableCell.appendChild(document.createElement("input"));
			currentTableCellCheckbox.type = "checkbox";
			currentTableCellCheckbox.id = "traderightcheckbox40";
			currentTableCellCheckbox.title = "Check this box to include this Get Out of Jail Free Card in the trade.";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcolor";
			currentTableCell.style.backgroundColor = "white";
			currentTableCell.style.borderColor = "grey";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellname";

			currentTableCell.textContent = "Get Out of Jail Free Card";
		}

		if (initiator.chanceJailCard) {
			currentTableRow = initiatorSideTable.appendChild(document.createElement("tr"));
			currentTableRow.onclick = tableRowOnClick;

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcheckbox";
			currentTableCellCheckbox = currentTableCell.appendChild(document.createElement("input"));
			currentTableCellCheckbox.type = "checkbox";
			currentTableCellCheckbox.id = "tradeleftcheckbox41";
			currentTableCellCheckbox.title = "Check this box to include this Get Out of Jail Free Card in the trade.";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcolor";
			currentTableCell.style.backgroundColor = "white";
			currentTableCell.style.borderColor = "grey";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellname";

			currentTableCell.textContent = "Get Out of Jail Free Card";
		} else if (recipient.chanceJailCard) {
			currentTableRow = recipientSideTable.appendChild(document.createElement("tr"));
			currentTableRow.onclick = tableRowOnClick;

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcheckbox";
			currentTableCellCheckbox = currentTableCell.appendChild(document.createElement("input"));
			currentTableCellCheckbox.type = "checkbox";
			currentTableCellCheckbox.id = "traderightcheckbox41";
			currentTableCellCheckbox.title = "Check this box to include this Get Out of Jail Free Card in the trade.";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellcolor";
			currentTableCell.style.backgroundColor = "white";
			currentTableCell.style.borderColor = "grey";

			currentTableCell = currentTableRow.appendChild(document.createElement("td"));
			currentTableCell.className = "propertycellname";

			currentTableCell.textContent = "Get Out of Jail Free Card";
		}

		if (initiatorSideTable.lastChild) {
			initiatorProperty.appendChild(initiatorSideTable);
		} else {
			initiatorProperty.textContent = initiator.name + " has no properties to trade.";
		}

		if (recipientSideTable.lastChild) {
			recipientProperty.appendChild(recipientSideTable);
		} else {
			recipientProperty.textContent = recipient.name + " has no properties to trade.";
		}

		document.getElementById("trade-leftp-name").textContent = initiator.name;

		currentName = document.getElementById("trade-rightp-name");

		if (allowRecipientToBeChanged && pcount > 2) {
			// Empty element.
			while (currentName.lastChild) {
				currentName.removeChild(currentName.lastChild);
			}

			nameSelect = currentName.appendChild(document.createElement("select"));
			for (var i = 1; i <= pcount; i++) {
				if (i === initiator.index) {
					continue;
				}

				currentOption = nameSelect.appendChild(document.createElement("option"));
				currentOption.value = i + "";
				currentOption.style.color = player[i].color;
				currentOption.textContent = player[i].name;

				if (i === recipient.index) {
					currentOption.selected = "selected";
				}
			}

			nameSelect.onchange = function() {
				resetTrade(currentInitiator, player[parseInt(this.value, 10)], true);
			};

			nameSelect.title = "Select a player to trade with.";
		} else {
			currentName.textContent = recipient.name;
		}

		document.getElementById("trade-leftp-money").value = "0";
		document.getElementById("trade-rightp-money").value = "0";

	};

	// Why an offer can no longer be carried out ("" = it still can): the property must still belong to the one giving
	// it and have no buildings on its colour group (the same rule the trade window follows when the offer is made),
	// and a Get Out of Jail Free card must still be in the giver's hand.
	var tradeProblem = function(t) {
		var a = t.getInitiator(), b = t.getRecipient();
		for (var i = 0; i < 40; i++) {
			var f = t.getProperty(i);
			if (!f) continue;
			var sq = square[i];
			if (sq.owner !== (f === 1 ? a.index : b.index)) return sq.name + " no longer belongs to " + (f === 1 ? a.name : b.name) + ".";
			var group = sq.group || [i];
			for (var g = 0; g < group.length; g++) {
				if (square[group[g]].house || square[group[g]].hotel) return "there are buildings on the " + sq.name + " colour group.";
			}
		}
		var cc = t.getCommunityChestJailCard(), ch = t.getChanceJailCard();
		if (cc && !(cc === 1 ? a : b).communityChestJailCard) return "the Get Out of Jail Free card is gone.";
		if (ch && !(ch === 1 ? a : b).chanceJailCard) return "the Get Out of Jail Free card is gone.";
		return "";
	};

	var readTrade = function() {
		var initiator = currentInitiator;
		var recipient = currentRecipient;
		var property = new Array(40);
		var money;
		var communityChestJailCard;
		var chanceJailCard;

		for (var i = 0; i < 40; i++) {

			if (document.getElementById("tradeleftcheckbox" + i) && document.getElementById("tradeleftcheckbox" + i).checked) {
				property[i] = 1;
			} else if (document.getElementById("traderightcheckbox" + i) && document.getElementById("traderightcheckbox" + i).checked) {
				property[i] = -1;
			} else {
				property[i] = 0;
			}
		}

		if (document.getElementById("tradeleftcheckbox40") && document.getElementById("tradeleftcheckbox40").checked) {
			communityChestJailCard = 1;
		} else if (document.getElementById("traderightcheckbox40") && document.getElementById("traderightcheckbox40").checked) {
			communityChestJailCard = -1;
		} else {
			communityChestJailCard = 0;
		}

		if (document.getElementById("tradeleftcheckbox41") && document.getElementById("tradeleftcheckbox41").checked) {
			chanceJailCard = 1;
		} else if (document.getElementById("traderightcheckbox41") && document.getElementById("traderightcheckbox41").checked) {
			chanceJailCard = -1;
		} else {
			chanceJailCard = 0;
		}

		money = parseInt(document.getElementById("trade-leftp-money").value, 10) || 0;
		money -= parseInt(document.getElementById("trade-rightp-money").value, 10) || 0;

		var trade = new Trade(initiator, recipient, money, property, communityChestJailCard, chanceJailCard);

		return trade;
	};

	var writeTrade = function(tradeObj) {
		resetTrade(tradeObj.getInitiator(), tradeObj.getRecipient(), false);

		for (var i = 0; i < 40; i++) {

			if (document.getElementById("tradeleftcheckbox" + i)) {
				document.getElementById("tradeleftcheckbox" + i).checked = false;
				if (tradeObj.getProperty(i) === 1) {
					document.getElementById("tradeleftcheckbox" + i).checked = true;
				}
			}

			if (document.getElementById("traderightcheckbox" + i)) {
				document.getElementById("traderightcheckbox" + i).checked = false;
				if (tradeObj.getProperty(i) === -1) {
					document.getElementById("traderightcheckbox" + i).checked = true;
				}
			}
		}

		if (document.getElementById("tradeleftcheckbox40")) {
			if (tradeObj.getCommunityChestJailCard() === 1) {
				document.getElementById("tradeleftcheckbox40").checked = true;
			} else {
				document.getElementById("tradeleftcheckbox40").checked = false;
			}
		}

		if (document.getElementById("traderightcheckbox40")) {
			if (tradeObj.getCommunityChestJailCard() === -1) {
				document.getElementById("traderightcheckbox40").checked = true;
			} else {
				document.getElementById("traderightcheckbox40").checked = false;
			}
		}

		if (document.getElementById("tradeleftcheckbox41")) {
			if (tradeObj.getChanceJailCard() === 1) {
				document.getElementById("tradeleftcheckbox41").checked = true;
			} else {
				document.getElementById("tradeleftcheckbox41").checked = false;
			}
		}

		if (document.getElementById("traderightcheckbox41")) {
			if (tradeObj.getChanceJailCard() === -1) {
				document.getElementById("traderightcheckbox41").checked = true;
			} else {
				document.getElementById("traderightcheckbox41").checked = false;
			}
		}

		if (tradeObj.getMoney() > 0) {
			document.getElementById("trade-leftp-money").value = tradeObj.getMoney() + "";
		} else {
			document.getElementById("trade-rightp-money").value = (-tradeObj.getMoney()) + "";
		}

	};

	this.trade = function(tradeObj) {
		// Trade is a pop-up panel (see styles.css #trade); the board stays visible behind it.
		$("#trade").show();
		$("#proposetradebutton").show();
		$("#canceltradebutton").show();
		$("#accepttradebutton").hide();
		$("#rejecttradebutton").hide();

		if (tradeObj instanceof Trade) {
			writeTrade(tradeObj);
			this.proposeTrade();
		} else {
			// Online play: any player may start a trade, not only the one whose turn it is (window.onlineTradeSelf = my number).
			var initiator = (window.onlineTradeSelf && player[window.onlineTradeSelf]) || player[turn];
			var recipient = initiator.index === 1 ? player[2] : player[1];

			currentInitiator = initiator;
			currentRecipient = recipient;

			resetTrade(initiator, recipient, true);
		}
	};


	// Used by online play: the trade shown in the panel as plain data, and the reverse.
	this.snapshotTrade = function() {
		var t = readTrade();
		var props = [];
		for (var i = 0; i < 40; i++) props[i] = t.getProperty(i) || 0;
		return {i: t.getInitiator().index, r: t.getRecipient().index, m: t.getMoney(), p: props,
			cc: t.getCommunityChestJailCard() || 0, ch: t.getChanceJailCard() || 0};
	};

	this.applyTrade = function(s) {
		pendingTradeNames = [player[s.i].name, player[s.r].name];
		this.trade(new Trade(player[s.i], player[s.r], s.m, s.p, s.cc, s.ch));
	};

	// Online play: a player who stays away is removed from the game; the bank takes everything.
	this.forfeit = function() {
		var p = player[turn];
		auctionQueue = [];
		$("#popupbackground").hide();
		$("#popupwrap").hide();
		$("#trade").hide();
		// A player removed for being away: everything goes straight back to the bank (no auction of each property; the
		// remove button promises exactly this). Only a bankruptcy during the game sends the properties to auction.
		for (var i = 0; window.FORFEIT_TO_BANK !== false && i < 40; i++) {
			if (square[i].owner == p.index) {
				square[i].owner = 0;
				square[i].mortgage = false;
				square[i].house = 0;
				square[i].hotel = 0;
			}
		}
		p.money = -1;
		p.creditor = 0;
		game.bankruptcy();
	};

	// Online play: the creditor's "unmortgage" link after a bankruptcy, as a shareable action.
	this.bankruptcyUnmortgageSquare = function(i) {
		var p = player[turn];
		var sq = square[i];
		var credit = player[p.creditor];
		var price = Math.round(sq.price * 0.5);
		if (!credit || !sq.mortgage || sq.owner !== credit.index || price > credit.money) return;
		credit.pay(price, 0);
		sq.mortgage = false;
		addAlert(credit.name + " unmortgaged " + sq.name + " for $" + price + ".", "mortgage");
		$("#bankunmortgage" + i).closest("tr").hide();
	};

	this.cancelTrade = function() {
		if (pendingTradeNames) {
			// (online: window.tradeEnd says why the offer ended)
			if (window.tradeEnd == "withdrawn") { addAlert(pendingTradeNames[0] + " withdrew the trade offered to " + pendingTradeNames[1] + ".", "trade"); }
			else if (window.tradeEnd == "expired") { addAlert("The trade offered by " + pendingTradeNames[0] + " to " + pendingTradeNames[1] + " expired.", "trade"); }
			else { addAlert(pendingTradeNames[1] + " declined the trade offered by " + pendingTradeNames[0] + ".", "trade"); }
			pendingTradeNames = null;
		}
		window.tradeEnd = undefined;
		$("#trade").hide();
		$("#buy-menu-item").click(); // back to the first tab


		if (!player[turn].human) {
			player[turn].AI.alertList = "";
			game.next();
		}

	};

	this.acceptTrade = function(tradeObj) {
		if (isNaN(document.getElementById("trade-leftp-money").value)) {
			document.getElementById("trade-leftp-money").value = "This value must be a number.";
			document.getElementById("trade-leftp-money").style.color = "red";
			return false;
		}

		if (isNaN(document.getElementById("trade-rightp-money").value)) {
			document.getElementById("trade-rightp-money").value = "This value must be a number.";
			document.getElementById("trade-rightp-money").style.color = "red";
			return false;
		}

		var showAlerts = true;
		var money;
		var initiator;
		var recipient;

		if (tradeObj) {
			showAlerts = false;
		} else {
			tradeObj = readTrade();
		}

		money = tradeObj.getMoney();
		initiator = tradeObj.getInitiator();
		recipient = tradeObj.getRecipient();

		// Online, the game goes on while an offer waits for its answer, so what was offered may have changed hands or
		// been built on since. Such an offer is cancelled (the same in every browser) instead of being carried out.
		var problem = tradeProblem(tradeObj);
		if (problem) {
			addAlert("The trade between " + initiator.name + " and " + recipient.name + " was cancelled: " + problem, "trade");
			pendingTradeNames = null;
			window.tradeEnd = undefined;
			$("#trade").hide();
			$("#buy-menu-item").click();
			return false;
		}

		if (money > 0 && money > initiator.money) {
			document.getElementById("trade-leftp-money").value = initiator.name + " does not have $" + money + ".";
			document.getElementById("trade-leftp-money").style.color = "red";
			return false;
		} else if (money < 0 && -money > recipient.money) {
			document.getElementById("trade-rightp-money").value = recipient.name + " does not have $" + (-money) + ".";
			document.getElementById("trade-rightp-money").style.color = "red";
			return false;
		}

		var isAPropertySelected = 0;

		// Ensure that some properties are selected.
		for (var i = 0; i < 40; i++) {
			isAPropertySelected |= tradeObj.getProperty(i);
		}

		isAPropertySelected |= tradeObj.getCommunityChestJailCard();
		isAPropertySelected |= tradeObj.getChanceJailCard();

		if (isAPropertySelected === 0) {
			popup("<p>One or more properties must be selected in order to trade.</p>");

			return false;
		}

		if (showAlerts && !confirm(initiator.name + ", are you sure you want to make this exchange with " + recipient.name + "?")) {
			return false;
		}

		// One line on the board for the whole deal (the single "received ..." lines stay in the history only).
		var gives = function(sign, who, other) {
			var items = [];
			for (var k = 0; k < 40; k++) if (tradeObj.getProperty(k) === sign) items.push(square[k].name);
			if (tradeObj.getCommunityChestJailCard() === sign || tradeObj.getChanceJailCard() === sign) items.push("a Get Out of Jail Free card");
			if (sign * tradeObj.getMoney() > 0) items.push("$" + Math.abs(tradeObj.getMoney()));
			return who.name + " gave " + (items.join(", ") || "nothing");
		};
		pendingTradeNames = null;
		addAlert(initiator.name + " and " + recipient.name + " agreed on a trade. " + gives(1, initiator) + "; " + gives(-1, recipient) + ".", "trade");

		// Exchange properties
		for (var i = 0; i < 40; i++) {

			if (tradeObj.getProperty(i) === 1) {
				square[i].owner = recipient.index;
				addAlert(recipient.name + " received " + square[i].name + " from " + initiator.name + ".");
			} else if (tradeObj.getProperty(i) === -1) {
				square[i].owner = initiator.index;
				addAlert(initiator.name + " received " + square[i].name + " from " + recipient.name + ".");
			}

		}

		if (tradeObj.getCommunityChestJailCard() === 1) {
			initiator.communityChestJailCard = false;
			recipient.communityChestJailCard = true;
			addAlert(recipient.name + ' received a "Get Out of Jail Free" card from ' + initiator.name + ".");
		} else if (tradeObj.getCommunityChestJailCard() === -1) {
			initiator.communityChestJailCard = true;
			recipient.communityChestJailCard = false;
			addAlert(initiator.name + ' received a "Get Out of Jail Free" card from ' + recipient.name + ".");
		}

		if (tradeObj.getChanceJailCard() === 1) {
			initiator.chanceJailCard = false;
			recipient.chanceJailCard = true;
			addAlert(recipient.name + ' received a "Get Out of Jail Free" card from ' + initiator.name + ".");
		} else if (tradeObj.getChanceJailCard() === -1) {
			initiator.chanceJailCard = true;
			recipient.chanceJailCard = false;
			addAlert(initiator.name + ' received a "Get Out of Jail Free" card from ' + recipient.name + ".");
		}

		// Exchange money.
		if (money > 0) {
			initiator.pay(money, recipient.index);
			recipient.money += money;

			addAlert(recipient.name + " received $" + money + " from " + initiator.name + ".");
		} else if (money < 0) {
			money = -money;

			recipient.pay(money, initiator.index);
			initiator.money += money;

			addAlert(initiator.name + " received $" + money + " from " + recipient.name + ".");
		}

		updateOwned();
		updateMoney();

		$("#trade").hide();
		$("#buy-menu-item").click(); // back to the first tab

		if (!player[turn].human) {
			player[turn].AI.alertList = "";
			game.next();
		}
	};

	this.proposeTrade = function() {
		if (isNaN(document.getElementById("trade-leftp-money").value)) {
			document.getElementById("trade-leftp-money").value = "This value must be a number.";
			document.getElementById("trade-leftp-money").style.color = "red";
			return false;
		}

		if (isNaN(document.getElementById("trade-rightp-money").value)) {
			document.getElementById("trade-rightp-money").value = "This value must be a number.";
			document.getElementById("trade-rightp-money").style.color = "red";
			return false;
		}

		var tradeObj = readTrade();
		var money = tradeObj.getMoney();
		var initiator = tradeObj.getInitiator();
		var recipient = tradeObj.getRecipient();
		var reversedTradeProperty = [];

		if (money > 0 && money > initiator.money) {
			document.getElementById("trade-leftp-money").value = initiator.name + " does not have $" + money + ".";
			document.getElementById("trade-leftp-money").style.color = "red";
			return false;
		} else if (money < 0 && -money > recipient.money) {
			document.getElementById("trade-rightp-money").value = recipient.name + " does not have $" + (-money) + ".";
			document.getElementById("trade-rightp-money").style.color = "red";
			return false;
		}

		var isAPropertySelected = 0;

		// Ensure that some properties are selected.
		for (var i = 0; i < 40; i++) {
			reversedTradeProperty[i] = -tradeObj.getProperty(i);
			isAPropertySelected |= tradeObj.getProperty(i);
		}

		isAPropertySelected |= tradeObj.getCommunityChestJailCard();
		isAPropertySelected |= tradeObj.getChanceJailCard();

		if (isAPropertySelected === 0) {
			popup("<p>One or more properties must be selected in order to trade.</p>");

			return false;
		}

		if (initiator.human && !confirm(initiator.name + ", are you sure you want to make this offer to " + recipient.name + "?")) {
			return false;
		}

		var reversedTrade = new Trade(recipient, initiator, -money, reversedTradeProperty, -tradeObj.getCommunityChestJailCard(), -tradeObj.getChanceJailCard());

		if (recipient.human) {

			writeTrade(reversedTrade);

			$("#proposetradebutton").hide();
			$("#canceltradebutton").hide();
			$("#accepttradebutton").show();
			$("#rejecttradebutton").show();

			addAlert(initiator.name + " initiated a trade with " + recipient.name + ".", "trade");
			pendingTradeNames = [initiator.name, recipient.name];
			popup("<p>" + initiator.name + " has proposed a trade with you, " + recipient.name + ". You may accept, reject, or modify the offer.</p>");
		} else {
			var tradeResponse = recipient.AI.acceptTrade(tradeObj);

			if (tradeResponse === true) {
				popup("<p>" + recipient.name + " has accepted your offer.</p>");
				this.acceptTrade(reversedTrade);
			} else if (tradeResponse === false) {
				popup("<p>" + recipient.name + " has declined your offer.</p>");
				return;
			} else if (tradeResponse instanceof Trade) {
				popup("<p>" + recipient.name + " has proposed a counteroffer.</p>");
				writeTrade(tradeResponse);

				$("#proposetradebutton, #canceltradebutton").hide();
				$("#accepttradebutton").show();
				$("#rejecttradebutton").show();
			}
		}
	};



	// Bankrupcy functions:




	this.eliminatePlayer = function() {
		var p = player[turn];

		if (typeof window.onPlayerEliminated === "function") window.onPlayerEliminated(p.name);

		for (var i = p.index; i < pcount; i++) {
			player[i] = player[i + 1];
			player[i].index = i;

		}

		for (var i = 0; i < 40; i++) {
			if (square[i].owner >= p.index) {
				square[i].owner--;
			}
		}

		pcount--;
		turn--;

		if (pcount === 2) {
			document.getElementById("stats").style.width = "454px";
		} else if (pcount === 3) {
			document.getElementById("stats").style.width = "686px";
		}

		if (pcount === 1) {
			updateMoney();
			$("#control").hide();
			$("#board").hide();
			$("#refresh").show();

			// // Display land counts for survey purposes.
			// var text;
			// for (var i = 0; i < 40; i++) {
				// if (i === 0)
					// text = square[i].landcount;
				// else
					// text += " " + square[i].landcount;
			// }
			// document.getElementById("refresh").innerHTML += "<br><br><div><textarea type='text' style='width: 980px;' onclick='javascript:select();' />" + text + "</textarea></div>";

			if (typeof window.sfx === "function") window.sfx("win", player[1].name);
			if (typeof window.onGameEnd === "function") window.onGameEnd(player[1].name);

			popup("<p>Congratulations, " + player[1].name + ", you have won the game.</p><div>");

		} else {
			play();
		}
	};

	this.bankruptcyUnmortgage = function() {
		var p = player[turn];

		if (p.creditor === 0) {
			game.eliminatePlayer();
			return;
		}

		var HTML = "<p>" + player[p.creditor].name + ", you may unmortgage any of the following properties, interest free, by clicking on them. Click OK when finished.</p><table>";
		var price;

		for (var i = 0; i < 40; i++) {
			sq = square[i];
			if (sq.owner == p.index && sq.mortgage) {
				price = Math.round(sq.price * 0.5);

				HTML += "<tr><td class='propertycellcolor' style='background: " + sq.color + ";";

				if (sq.groupNumber == 1 || sq.groupNumber == 2) {
					HTML += " border: 1px solid grey;";
				} else {
					HTML += " border: 1px solid " + sq.color + ";";
				}

				// Player already paid interest, so they can unmortgage for the mortgage price.
				HTML += "' onmouseover='showdeed(" + i + ");' onmouseout='hidedeed();'></td><td class='propertycellname'><a href='javascript:void(0);' id='bankunmortgage" + i + "' title='Unmortgage " + sq.name + " for $" + price + ".' onclick='game.bankruptcyUnmortgageSquare(" + i + ");'>Unmortgage " + sq.name + " ($" + price + ")</a></td></tr>";

				sq.owner = p.creditor;

			}
		}

		HTML += "</table>";

		popup(HTML, game.eliminatePlayer);
	};

	this.resign = function() {
		popup("<p>Are you sure you want to resign?</p>", game.bankruptcy, "Yes/No");
	};

	this.bankruptcy = function() {
		var p = player[turn];
		var pcredit = player[p.creditor];
		var bankruptcyUnmortgageFee = 0;


		if (p.money >= 0) {
			return;
		}

		addAlert(p.name + " is bankrupt.", "bankrupt");

		// An open trade offer that this player is part of ends with the player.
		if ($("#trade").css("display") !== "none" && (currentInitiator === p || currentRecipient === p)) {
			addAlert("The open trade offer was cancelled.", "trade");
			pendingTradeNames = null;
			window.tradeEnd = undefined;
			$("#trade").hide();
		}

		if (p.creditor !== 0) {
			pcredit.money += p.money;
		}

		for (var i = 0; i < 40; i++) {
			sq = square[i];
			if (sq.owner == p.index) {
				// Mortgaged properties will be tranfered by bankruptcyUnmortgage();
				if (!sq.mortgage) {
					sq.owner = p.creditor;
				} else {
					bankruptcyUnmortgageFee += Math.round(sq.price * 0.1);
				}

				if (sq.house > 0) {
					if (p.creditor !== 0) {
						pcredit.money += sq.houseprice * 0.5 * sq.house;
					}
					sq.hotel = 0;
					sq.house = 0;
				}

				if (p.creditor === 0) {
					sq.mortgage = false;
					game.addPropertyToAuctionQueue(i);
					sq.owner = 0;
				}
			}
		}

		updateMoney();

		if (p.chanceJailCard) {
			p.chanceJailCard = false;
			if (pcredit) pcredit.chanceJailCard = true;
		}

		if (p.communityChestJailCard) {
			p.communityChestJailCard = false;
			if (pcredit) pcredit.communityChestJailCard = true;
		}

		if (pcount === 2 || bankruptcyUnmortgageFee === 0 || p.creditor === 0) {
			game.eliminatePlayer();
		} else {
			addAlert(pcredit.name + " paid $" + bankruptcyUnmortgageFee + " interest on the mortgaged properties received from " + p.name + ".", "bankrupt");
			popup("<p>" + pcredit.name + ", you must pay $" + bankruptcyUnmortgageFee + " interest on the mortgaged properties you received from " + p.name + ".</p>", function() {player[pcredit.index].pay(bankruptcyUnmortgageFee, 0); game.bankruptcyUnmortgage();});
		}
	};

}

var game;
var GO_SALARY = 200; // what a player collects for passing (or landing on) GO
// $ for stopping exactly on GO (rule set 2: 300; old online games set window.GO_LAND_SALARY themselves)
function goLandSalary() { return typeof window.GO_LAND_SALARY === "number" ? window.GO_LAND_SALARY : 300; }


// The colour names offered in the setup, shown in the game's palette (the same tones as the property groups).
var PLAYER_COLORS = {yellow: "#facc15", blue: "#3b82f6", red: "#ef4444", lime: "#22c55e", green: "#16a34a", aqua: "#22d3ee", orange: "#fb923c", purple: "#a855f7", fuchsia: "#ec4899", teal: "#14b8a6", navy: "#1e40af", maroon: "#9f1239", olive: "#a3a32a", gray: "#9ca3af", silver: "#d1d5db", black: "#52525b"};
function playerColor(name) {
	return PLAYER_COLORS[String(name).toLowerCase()] || name;
}

function Player(name, color) {
	this.name = name;
	this.color = playerColor(color);
	this.position = 0;
	this.money = 1500;
	this.creditor = -1;
	this.jail = false;
	this.jailroll = 0;
	this.communityChestJailCard = false;
	this.chanceJailCard = false;
	this.bidding = true;
	this.human = true;
	// this.AI = null;

	this.pay = function (amount, creditor) {
		if (amount <= this.money) {
			this.money -= amount;

			updateMoney();

			return true;
		} else {
			this.money -= amount;
			this.creditor = creditor;

			updateMoney();

			return false;
		}
	};
}

// paramaters:
// initiator: object Player
// recipient: object Player
// money: integer, positive for offered, negative for requested
// property: array of integers, length: 40
// communityChestJailCard: integer, 1 means offered, -1 means requested, 0 means neither
// chanceJailCard: integer, 1 means offered, -1 means requested, 0 means neither
function Trade(initiator, recipient, money, property, communityChestJailCard, chanceJailCard) {
	// For each property and get out of jail free cards, 1 means offered, -1 means requested, 0 means neither.

	this.getInitiator = function() {
		return initiator;
	};

	this.getRecipient = function() {
		return recipient;
	};

	this.getProperty = function(index) {
		return property[index];
	};

	this.getMoney = function() {
		return money;
	};

	this.getCommunityChestJailCard = function() {
		return communityChestJailCard;
	};

	this.getChanceJailCard = function() {
		return chanceJailCard;
	};
}

var player = [];
var pcount;
var turn = 0, doublecount = 0;
// Overwrite an array with numbers from one to the array's length in a random order.
Array.prototype.randomize = function(length) {
	length = (length || this.length);
	var num;
	var indexArray = [];

	for (var i = 0; i < length; i++) {
		indexArray[i] = i;
	}

	for (var i = 0; i < length; i++) {
		// Generate random number between 0 and indexArray.length - 1.
		num = Math.floor(gameRandom() * indexArray.length);
		this[i] = indexArray[num] + 1;

		indexArray.splice(num, 1);
	}
};

// function show(element) {
	// // Element may be an HTML element or the id of one passed as a string.
	// if (element.constructor == String) {
		// element = document.getElementById(element);
	// }

	// if (element.tagName == "INPUT" || element.tagName == "SPAN" || element.tagName == "LABEL") {
		// element.style.display = "inline";
	// } else {
		// element.style.display = "block";
	// }
// }

// function hide(element) {
	// // Element may be an HTML element or the id of one passed as a string.
	// if (element.constructor == String) {
		// document.getElementById(element).style.display = "none";
	// } else {
		// element.style.display = "none";
	// }
// }

// The game history keeps every line. The board shows only the ones that were given a kind:
// "rent", "buy", "build", "jail", "trade", "money", "mortgage", "bankrupt" (rolls, turns and landing stay hidden).
var pendingTradeNames = null; // [offered by, offered to] while a trade offer waits for an answer

// After the computer has moved, its turn stays on the board for a moment (token, dice, feed lines), then the game goes on by itself.
// This replaces the pop-up that used to list the turn and wait for OK.
var AI_SHOW_MS = 1800;
function aiShow(next) {
	setTimeout(next, AI_SHOW_MS);
}

function addAlert(alertText, kind) {
	// Hook: the app keeps a readable log of the game (see src/session.js).
	if (typeof window.onGameEvent === "function") window.onGameEvent(alertText);
	// Hook: sound effects (src/sound.js) choose a sound from the kind and the text of the line.
	if (typeof window.onGameSound === "function") window.onGameSound(kind, alertText);
	// Hook: board animations (src/fx.js) - rent, GO, jail, mortgage, bankruptcy.
	if (typeof window.onGameFx === "function") window.onGameFx(kind, alertText);

	if (!player[turn].human) {
		player[turn].AI.alertList += "<div>" + alertText + "</div>";
	}
	// The computer's turn is played out on the board instead of in a pop-up: its roll and landing show in the feed too.
	if (!kind && player[turn] && !player[turn].human) {
		if (/ rolled /.test(alertText)) kind = "roll";
		else if (/ landed on /.test(alertText)) kind = "land";
	}
	if (!kind) return;

	$alert = $("#alert");

	var $line = $(document.createElement("div")).addClass("ev ev-" + kind).text(alertText).appendTo($alert);
	// only the latest few events stay on the board
	while ($alert.children().length > 3) $alert.children().first().remove();
	// Coloured dot in front of the line: the colour of the player the line is about.
	for (var pi = 1; pi <= pcount; pi++) {
		if (player[pi] && alertText.indexOf(player[pi].name) === 0) { $line.css("--dot", player[pi].color); break; }
	}

	// Animate scrolling down alert element.
	$alert.stop().animate({"scrollTop": $alert.prop("scrollHeight")}, 1000);

}

// Pop-up header: the kind of message decides the little badge (icon + title) and its colour (CSS: #popup[data-kind]).
// Purely visual: it is worked out from the text itself, so every screen shows the same thing.
function popupKind(HTML, yesNo) {
	var t = String(HTML).toLowerCase();
	if (t.indexOf("chance_icon") !== -1) return ["chance", "?", "Chance"];
	if (t.indexOf("community_chest_icon") !== -1) return ["chest", "\u2605", "Community Chest"];
	if (/^\s*<div[^>]*>\s*auction/.test(t)) return ["money", "$", "Auction"];
	if (t.indexOf("won the game") !== -1) return ["win", "\u2605", "Winner"];
	if (t.indexOf("bankrupt") !== -1) return ["bad", "\u2715", "Bankruptcy"];
	if (yesNo) return ["ask", "?", "Please confirm"];
	if (t.indexOf("jail") !== -1) return ["bad", "!", "Jail"];
	if (t.indexOf("trade") !== -1 || t.indexOf("offer") !== -1) return ["trade", "\u21C4", "Trade"];
	if (t.indexOf("$") !== -1) return ["money", "$", "Payment"];
	return ["info", "i", "Notice"];
}

function popup(HTML, action, option) {
	document.getElementById("popuptext").innerHTML = HTML;
	var puKind = popupKind(HTML, String(option || action).toLowerCase() === "yes/no");
	var puEl = document.getElementById("popup");
	puEl.setAttribute("data-kind", puKind[0]);
	puEl.setAttribute("data-icon", puKind[1]);
	puEl.setAttribute("data-title", puKind[2]);
	document.getElementById("popup").style.width = "300px";
	document.getElementById("popup").style.top = "0px";
	document.getElementById("popup").style.left = "0px";

	if (!option && typeof action === "string") {
		option = action;
	}

	option = option ? option.toLowerCase() : "";

	if (typeof action !== "function") {
		action = null;
	}

	// Yes/No
	if (option === "yes/no") {
		document.getElementById("popuptext").innerHTML += "<div><input type=\"button\" value=\"Yes\" id=\"popupyes\" /><input type=\"button\" value=\"No\" id=\"popupno\" /></div>";

		$("#popupyes, #popupno").on("click", function() {
			$("#popupwrap").hide();
			$("#popupbackground").fadeOut(400);
		});

		$("#popupyes").on("click", action);

	// Ok
	} else if (option !== "blank") {
		$("#popuptext").append("<div><input type='button' value='OK' id='popupclose' /></div>");
		$("#popupclose").focus();

		$("#popupclose").on("click", function() {
			clearTimeout(window.popupAutoTimer);
			$("#popupwrap").hide();
			$("#popupbackground").fadeOut(400);
		}).on("click", action);

	}

	// Plain messages (no action, no question) fade away by themselves after 5 seconds. The pop-up is only made
	// invisible (pu-gone), it stays "open", so the online relay still sees the same state on every screen.
	// Chance / Community Chest cards press OK for the player after 5 seconds (the card then does what it says,
	// exactly as if OK was clicked). Online, only the player whose turn it is presses it; the others get it through the relay.
	clearTimeout(window.popupAutoTimer);
	$("#popupwrap, #popupbackground").removeClass("pu-gone");
	var isCard = (puKind[0] === "chance" || puKind[0] === "chest") && typeof action === "function" && option !== "yes/no" && option !== "blank";
	var cardAuto = isCard && (!window.onlineMayAutoClick || window.onlineMayAutoClick());
	var auto = (!action && option !== "yes/no" && option !== "blank") || cardAuto;
	puEl.setAttribute("data-auto", "");
	void puEl.offsetWidth; // so the countdown bar starts over for every new message
	puEl.setAttribute("data-auto", auto ? "1" : "");
	if (auto) {
		// counted from the moment it is shown, whatever the animations do
		window.popupAutoTimer = setTimeout(function() {
			if (cardAuto) {
				var ok = document.getElementById("popupclose");
				if (ok && $("#popupwrap").is(":visible")) ok.click();
			} else {
				$("#popupwrap, #popupbackground").addClass("pu-gone");
			}
		}, 5400);
	}
	// Show using animation.
	$("#popupbackground").fadeIn(400, function() {
		$("#popupwrap").show();
	});

}


// Keyboard for pop-ups: Enter = OK, Esc = No (never Enter on Yes/No, so nothing is confirmed by accident).
document.addEventListener("keydown", function(e) {
	var wrap = document.getElementById("popupwrap");
	if (!wrap || getComputedStyle(wrap).display === "none" || wrap.classList.contains("pu-gone")) return;
	var tag = e.target && e.target.tagName;
	if (tag === "INPUT" && e.target.type !== "button" || tag === "TEXTAREA" || tag === "SELECT") return;
	var btn = null;
	if (e.key === "Enter") btn = document.getElementById("popupclose");
	else if (e.key === "Escape") btn = document.getElementById("popupno");
	if (btn && document.activeElement !== btn) { e.preventDefault(); btn.click(); }
});

function updatePosition() {
	// Reset borders
	document.getElementById("jail").style.border = "1px solid black";
	document.getElementById("jailpositionholder").innerHTML = "";
	for (var i = 0; i < 40; i++) {
		document.getElementById("cell" + i).style.border = "1px solid black";
		document.getElementById("cell" + i + "positionholder").innerHTML = "";

	}

	var sq, left, top;

	for (var x = 0; x < 40; x++) {
		sq = square[x];
		left = 0;
		top = 0;

		for (var y = turn; y <= pcount; y++) {

			if (player[y].position == x && !player[y].jail) {

				document.getElementById("cell" + x + "positionholder").innerHTML += "<div class='cell-position' title='" + player[y].name + "' style='background-color: " + player[y].color + "; left: " + left + "px; top: " + top + "px;'></div>";
				if (left == 36) {
					left = 0;
					top = 12;
				} else
					left += 12;
			}
		}

		for (var y = 1; y < turn; y++) {

			if (player[y].position == x && !player[y].jail) {
				document.getElementById("cell" + x + "positionholder").innerHTML += "<div class='cell-position' title='" + player[y].name + "' style='background-color: " + player[y].color + "; left: " + left + "px; top: " + top + "px;'></div>";
				if (left == 36) {
					left = 0;
					top = 12;
				} else
					left += 12;
			}
		}
	}

	left = 0;
	top = 53;
	for (var i = turn; i <= pcount; i++) {
		if (player[i].jail) {
			document.getElementById("jailpositionholder").innerHTML += "<div class='cell-position' title='" + player[i].name + "' style='background-color: " + player[i].color + "; left: " + left + "px; top: " + top + "px;'></div>";

			if (left === 36) {
				left = 0;
				top = 41;
			} else {
				left += 12;
			}
		}
	}

	for (var i = 1; i < turn; i++) {
		if (player[i].jail) {
			document.getElementById("jailpositionholder").innerHTML += "<div class='cell-position' title='" + player[i].name + "' style='background-color: " + player[i].color + "; left: " + left + "px; top: " + top + "px;'></div>";
			if (left === 36) {
				left = 0;
				top = 41;
			} else
				left += 12;
		}
	}

	p = player[turn];

	if (p.jail) {
		document.getElementById("jail").style.border = "1px solid " + p.color;
	} else {
		document.getElementById("cell" + p.position).style.border = "1px solid " + p.color;
	}

	// for (var i=1; i <= pcount; i++) {
	// document.getElementById("enlarge"+player[i].position+"token").innerHTML+="<img src='"+tokenArray[i].src+"' height='30' width='30' />";
	// }
}

function updateMoney() {
	var p = player[turn];

	document.getElementById("pmoney").innerHTML = "$" + p.money;
	$("#manage-cash").text("$" + p.money);
	$(".money-bar-row").hide();

	for (var i = 1; i <= pcount; i++) {
		p_i = player[i];

		$("#moneybarrow" + i).show();
		document.getElementById("p" + i + "moneybar").style.border = "2px solid " + p_i.color;
		document.getElementById("p" + i + "money").innerHTML = p_i.money;
		document.getElementById("p" + i + "moneyname").innerHTML = p_i.name;

		// Small colour chips for the properties the player owns.
		var chipsHTML = "";
		for (var s = 0; s < 40; s++) {
			if (square[s].owner === i) {
				chipsHTML += "<i title='" + square[s].name.replace(/'/g, "&#39;") + "' style='background:" + (square[s].groupNumber >= 3 ? square[s].color : "#9ca3af") + "'></i>";
			}
		}
		document.getElementById("p" + i + "chips").innerHTML = chipsHTML;
	}

	if (document.getElementById("landed").innerHTML === "") {
		$("#landed").hide();
	}

	document.getElementById("quickstats").style.borderColor = p.color;

	if (p.money < 0) {
		// document.getElementById("nextbutton").disabled = true;
		$("#resignbutton").show();
		$("#nextbutton").hide();
	} else {
		// document.getElementById("nextbutton").disabled = false;
		$("#resignbutton").hide();
		$("#nextbutton").show();
	}
}

function updateDice() {
	var die0 = game.getDie(1);
	var die1 = game.getDie(2);

	$("#die0").show();
	$("#die1").show();

	if (document.images) {
		var element0 = document.getElementById("die0");
		var element1 = document.getElementById("die1");

		element0.classList.remove("die-no-img");
		element1.classList.remove("die-no-img");

		element0.title = "Die (" + die0 + " spots)";
		element1.title = "Die (" + die1 + " spots)";

		if (element0.firstChild) {
			element0 = element0.firstChild;
		} else {
			element0 = element0.appendChild(document.createElement("img"));
		}

		element0.src = "images/Monopoly-base-images/Die_" + die0 + ".png";
		element0.alt = die0;

		if (element1.firstChild) {
			element1 = element1.firstChild;
		} else {
			element1 = element1.appendChild(document.createElement("img"));
		}

		element1.src = "images/Monopoly-base-images/Die_" + die1 + ".png";
		element1.alt = die1;
	} else {
		document.getElementById("die0").textContent = die0;
		document.getElementById("die1").textContent = die1;

		document.getElementById("die0").title = "Die";
		document.getElementById("die1").title = "Die";
	}
}

function updateOwned() {
	var p = player[turn];
	var ownedCount = 0;
	for (var oc = 0; oc < 40; oc++) { if (square[oc].owner == turn) { ownedCount++; } }
	document.getElementById("manage-menu-item").setAttribute("data-count", ownedCount);
	$("#manage-cash").text("$" + p.money);
	var checkedproperty = getCheckedProperty();
	$("#option").show();
	$("#owned").show();

	var HTML = "",
	firstproperty = -1;

	var mortgagetext = "",
	housetext = "";
	var sq;

	for (var i = 0; i < 40; i++) {
		sq = square[i];
		if (sq.groupNumber && sq.owner === 0) {
			$("#cell" + i + "owner").hide();
			var unownedAnchor = document.getElementById("cell" + i + "owner").parentNode;
			unownedAnchor.classList.remove("owned");
			unownedAnchor.style.removeProperty("--owner");
		} else if (sq.groupNumber && sq.owner > 0) {
			var currentCellOwner = document.getElementById("cell" + i + "owner");

			currentCellOwner.style.display = "block";
			currentCellOwner.style.backgroundColor = player[sq.owner].color;
			currentCellOwner.style.boxShadow = "0 0 14px " + player[sq.owner].color + "66";
			currentCellOwner.title = player[sq.owner].name;
			// the whole square fades from the owner's colour (see board.css .cell-anchor.owned::before)
			currentCellOwner.parentNode.classList.add("owned");
			currentCellOwner.parentNode.style.setProperty("--owner", player[sq.owner].color);
		}
	}

	// Manage list: one card per colour group, with -/+/mortgage buttons on each row.
	var groups = [], groupOf = {};
	for (var i = 0; i < 40; i++) {
		sq = square[i];
		if (sq.groupNumber > 0 && sq.owner == turn) { // (squares that cannot be owned also have owner 0, which equals turn while no player is on turn)
			var key = sq.groupNumber >= 3 ? sq.color : "g" + sq.groupNumber;
			if (!(key in groupOf)) {
				groupOf[key] = groups.length;
				groups.push({sq: sq, rows: []});
			}
			groups[groupOf[key]].rows.push(i);
		}
	}
	var cards = [];
	if (p.communityChestJailCard) { cards.push(40); }
	if (p.chanceJailCard) { cards.push(41); }

	if (groups.length === 0 && cards.length === 0) {
		HTML = "<div class='mg-empty'>" + p.name + ", you don't have any properties.</div>";
		$("#option").hide();
	} else {
		firstproperty = groups.length ? groups[0].rows[0] : cards[0];
		for (var g = 0; g < groups.length; g++) {
			var gs = groups[g].sq;
			var title = gs.groupNumber == 1 ? "Stations" : gs.groupNumber == 2 ? "Utilities" : (gs.category ? gs.category.en : "Properties");
			var owned = groups[g].rows.length, total = gs.group.length;
			var full = owned === total;
			HTML += "<div class='mg-card'><div class='mg-head'><i class='mg-swatch' style='background:" + gs.color + "'></i><span class='mg-title'>" + title + "</span><span class='mg-badge" + (full ? " mg-set" : "") + "'>" + (full ? "SET" : owned + " OF " + total) + "</span><span class='mg-note'>" + (gs.groupNumber >= 3 ? (full ? "$" + gs.houseprice + " / house" : "need all " + total) : "") + "</span></div>";
			for (var r = 0; r < groups[g].rows.length; r++) {
				var i = groups[g].rows[r];
				sq = square[i];
				var pips = "";
				if (sq.groupNumber >= 3) {
					for (var k = 1; k <= 4; k++) { pips += "<i class='mg-pip" + (sq.house >= k ? " on" : "") + "'></i>"; }
					pips += "<i class='mg-pip mg-hotel" + (sq.hotel ? " on" : "") + "'></i>";
				}
				var rent = sq.mortgage ? "Mortgaged" : "Rent $" + currentRent(sq, full);
				HTML += "<div class='property-cell-row mg-row" + (sq.mortgage ? " mg-mort" : "") + "' data-sq='" + i + "'><input type='checkbox' id='propertycheckbox" + i + "' /><div class='mg-main'><span class='propertycellname mg-name' onmouseover='showdeed(" + i + ");' onmouseout='hidedeed();'>" + sq.name + "</span><span class='mg-sub'>" + pips + "<span class='mg-rent'>" + rent + "</span></span></div>" +
					"<button type='button' class='mg-btn mg-sell' data-act='sell' aria-label='Sell a house to the bank'></button><button type='button' class='mg-btn mg-buy' data-act='buy' aria-label='Build a house'>+</button><button type='button' class='mg-mort-btn' data-act='mort'></button></div>";
			}
			HTML += "</div>";
		}
		if (cards.length) {
			HTML += "<div class='mg-card'><div class='mg-head'><i class='mg-swatch' style='background:#fff'></i><span class='mg-title'>Cards</span></div>";
			for (var c = 0; c < cards.length; c++) {
				HTML += "<div class='property-cell-row mg-row' data-sq='" + cards[c] + "'><input type='checkbox' id='propertycheckbox" + cards[c] + "' /><div class='mg-main'><span class='mg-name'>Get Out of Jail Free Card</span></div></div>";
			}
			HTML += "</div>";
		}
		var housesum = 32, hotelsum = 12;
		for (var i = 0; i < 40; i++) {
			if (square[i].hotel == 1) { hotelsum--; } else { housesum -= square[i].house; }
		}
		HTML += "<p class='mg-foot'>Bank has " + housesum + " houses and " + hotelsum + " hotels. Build evenly across a complete set. Unmortgage = mortgage value + 10%.</p>";
	}

	document.getElementById("owned").innerHTML = HTML;

	// Per-row button state: ask the engine's own rules by selecting each row in turn.
	$("#owned .mg-row[data-sq]").each(function() {
		var n = +this.getAttribute("data-sq");
		if (n >= 40) { return; }
		$(".propertycellcheckbox, #owned input[type=checkbox]").prop("checked", false);
		document.getElementById("propertycheckbox" + n).checked = true;
		updateOption();
		var $row = $(this), q = square[n];
		function usable(id) {
			var el = document.getElementById(id);
			return el.style.display !== "none" && !el.disabled;
		}
		// One "Sell" button per row: it sells a house while the property has buildings, otherwise the property itself to the bank.
		var sellMode = (q.house || q.hotel) ? "house" : "prop";
		var sellOk = sellMode == "house" ? usable("sellhousebutton") : usable("sellpropertybutton");
		$row.find("[data-act=sell]").attr("data-mode", sellMode).prop("disabled", !sellOk).toggle(q.groupNumber >= 3 || sellMode == "prop");
		$row.find("[data-act=buy]").prop("disabled", !usable("buyhousebutton")).toggle(q.groupNumber >= 3);
		var mb = $row.find("[data-act=mort]");
		var ok = usable("mortgagebutton");
		mb.prop("disabled", !ok).toggleClass("mg-back", !!q.mortgage);
		mb.text(q.mortgage ? "\u2212$" + Math.round(q.price * 0.55) : "+$" + (q.price * 0.5));
		mb.attr("title", document.getElementById("mortgagebutton").title);
		$row.find("[data-act=buy]").attr("title", document.getElementById("buyhousebutton").title);
		// The sell button says what the bank pays: "Sell +$25" (a hotel: "Sell hotel +$25").
		if (sellMode == "house") {
			$row.find("[data-act=sell]").text((q.hotel ? "Sell hotel +$" : "Sell house +$") + (q.houseprice * 0.5)).attr("title", document.getElementById("sellhousebutton").title);
		} else {
			$row.find("[data-act=sell]").text("Sell property +$" + (q.price * 0.5)).attr("title", document.getElementById("sellpropertybutton").title);
		}
	});
	$("#owned input[type=checkbox]").prop("checked", false);

	// Select previously selected property.
	if (checkedproperty > -1 && document.getElementById("propertycheckbox" + checkedproperty)) {
		document.getElementById("propertycheckbox" + checkedproperty).checked = true;
	} else if (firstproperty > -1) {
		document.getElementById("propertycheckbox" + firstproperty).checked = true;
	}

	function selectRow(n) {
		$("#owned input[type=checkbox]").prop("checked", false);
		document.getElementById("propertycheckbox" + n).checked = true;
		$(".mg-row").removeClass("mg-sel");
		$(".mg-row[data-sq=" + n + "]").addClass("mg-sel");
		updateOption();
	}
	$(".property-cell-row").click(function(e) {
		var n = +this.getAttribute("data-sq");
		var btn = $(e.target).closest(".mg-btn, .mg-mort-btn");
		selectRow(n);
		if (btn.length && !btn.prop("disabled")) {
			var id = btn.attr("data-act") == "sell" ? (btn.attr("data-mode") == "prop" ? "sellpropertybutton" : "sellhousebutton") : btn.attr("data-act") == "buy" ? "buyhousebutton" : "mortgagebutton";
			document.getElementById(id).click();
		}
	});
	var cur = getCheckedProperty();
	if (cur > -1) { $(".mg-row[data-sq=" + cur + "]").addClass("mg-sel"); }
	updateOption();
}

function currentRent(sq, fullSet) {
	if (sq.groupNumber == 1) {
		var n = 0;
		for (var i = 0; i < sq.group.length; i++) { if (square[sq.group[i]].owner == sq.owner) { n++; } }
		return sq.baserent * Math.pow(2, Math.max(0, n - 1));
	}
	if (sq.groupNumber == 2) { return "4\u00d7 dice"; }
	if (sq.hotel) { return sq.rent5; }
	if (sq.house >= 1) { return sq["rent" + sq.house]; }
	return fullSet ? sq.baserent * 2 : sq.baserent;
}

// Selling a property to the bank: only an unmortgaged property without buildings, in a colour set without buildings.
function updateSellProperty(index) {
	var btn = document.getElementById("sellpropertybutton");
	if (!btn) { return; }
	var sq = index >= 0 && index < 40 ? square[index] : null;
	if (!sq || !sq.groupNumber || sq.owner <= 0) { $(btn).hide(); return; }
	var why = "";
	if (sq.mortgage) { why = "Unmortgage " + sq.name + " first."; }
	else if (sq.house || sq.hotel) { why = "Sell the houses on " + sq.name + " first."; }
	else if (sq.groupNumber >= 3) {
		for (var g = 0; g < sq.group.length; g++) { if (square[sq.group[g]].house || square[sq.group[g]].hotel) { why = "Sell the houses of this colour group first."; } }
	}
	$(btn).show();
	btn.disabled = !!why;
	btn.value = "Sell property ($" + (sq.price * 0.5) + ")";
	btn.title = why || "Sell " + sq.name + " to the bank for $" + (sq.price * 0.5) + ".";
}

function updateOption() {
	$("#option").show();
	updateSellProperty(getCheckedProperty());

	var allGroupUninproved = true;
	var allGroupUnmortgaged = true;
	var checkedproperty = getCheckedProperty();

	if (checkedproperty < 0 || checkedproperty >= 40) {
		$("#buyhousebutton").hide();
		$("#sellhousebutton").hide();
		$("#mortgagebutton").hide();


		var housesum = 32;
		var hotelsum = 12;

		for (var i = 0; i < 40; i++) {
			s = square[i];
			if (s.hotel == 1)
				hotelsum--;
			else
				housesum -= s.house;
		}

		$("#buildings").show();
		document.getElementById("buildings").innerHTML = "<img src='images/Monopoly-base-images/house.png' alt='' title='House' class='house' />:&nbsp;" + housesum + "&nbsp;&nbsp;<img src='images/Monopoly-base-images/hotel.png' alt='' title='Hotel' class='hotel' />:&nbsp;" + hotelsum;

		return;
	}

	$("#buildings").hide();
	var sq = square[checkedproperty];

	buyhousebutton = document.getElementById("buyhousebutton");
	sellhousebutton = document.getElementById("sellhousebutton");

	$("#mortgagebutton").show();
	document.getElementById("mortgagebutton").disabled = false;

	if (sq.mortgage) {
		document.getElementById("mortgagebutton").value = "Unmortgage ($" + Math.round(sq.price * 0.55) + ")";
		document.getElementById("mortgagebutton").title = "Unmortgage " + sq.name + " for $" + Math.round(sq.price * 0.55) + ".";
		$("#buyhousebutton").hide();
		$("#sellhousebutton").hide();

		allGroupUnmortgaged = false;
	} else {
		document.getElementById("mortgagebutton").value = "Mortgage ($" + (sq.price * 0.5) + ")";
		document.getElementById("mortgagebutton").title = "Mortgage " + sq.name + " for $" + (sq.price * 0.5) + ".";

		if (sq.groupNumber >= 3) {
			$("#buyhousebutton").show();
			$("#sellhousebutton").show();
			buyhousebutton.disabled = false;
			sellhousebutton.disabled = false;

			buyhousebutton.value = "Buy house ($" + sq.houseprice + ")";
			sellhousebutton.value = "Sell house ($" + (sq.houseprice * 0.5) + ")";
			buyhousebutton.title = "Buy a house for $" + sq.houseprice;
			sellhousebutton.title = "Sell a house for $" + (sq.houseprice * 0.5);

			if (sq.house == 4) {
				buyhousebutton.value = "Buy hotel ($" + sq.houseprice + ")";
				buyhousebutton.title = "Buy a hotel for $" + sq.houseprice;
			}
			if (sq.hotel == 1) {
				$("#buyhousebutton").hide();
				sellhousebutton.value = "Sell hotel ($" + (sq.houseprice * 0.5) + ")";
				sellhousebutton.title = "Sell a hotel for $" + (sq.houseprice * 0.5);
			}

			var maxhouse = 0;
			var minhouse = 5;

			for (var j = 0; j < max; j++) {

				if (square[currentSquare.group[j]].house > 0) {
					allGroupUninproved = false;
					break;
				}
			}

			var max = sq.group.length;
			for (var i = 0; i < max; i++) {
				s = square[sq.group[i]];

				if (s.owner !== sq.owner) {
					buyhousebutton.disabled = true;
					sellhousebutton.disabled = true;
					buyhousebutton.title = "Before you can buy a house, you must own all the properties of this color-group.";
				} else {

					if (s.house > maxhouse) {
						maxhouse = s.house;
					}

					if (s.house < minhouse) {
						minhouse = s.house;
					}

					if (s.house > 0) {
						allGroupUninproved = false;
					}

					if (s.mortgage) {
						allGroupUnmortgaged = false;
					}
				}
			}

			if (!allGroupUnmortgaged) {
				buyhousebutton.disabled = true;
				buyhousebutton.title = "Before you can buy a house, you must unmortgage all the properties of this color-group.";
			}

			// Force even building
			if (sq.house > minhouse) {
				buyhousebutton.disabled = true;

				if (sq.house == 1) {
					buyhousebutton.title = "Before you can buy another house, the other properties of this color-group must all have one house.";
				} else if (sq.house == 4) {
					buyhousebutton.title = "Before you can buy a hotel, the other properties of this color-group must all have 4 houses.";
				} else {
					buyhousebutton.title = "Before you can buy a house, the other properties of this color-group must all have " + sq.house + " houses.";
				}
			}
			if (sq.house < maxhouse) {
				sellhousebutton.disabled = true;

				if (sq.house == 1) {
					sellhousebutton.title = "Before you can sell house, the other properties of this color-group must all have one house.";
				} else {
					sellhousebutton.title = "Before you can sell a house, the other properties of this color-group must all have " + sq.house + " houses.";
				}
			}

			if (sq.house === 0 && sq.hotel === 0) {
				$("#sellhousebutton").hide();

			} else {
				$("#mortgagebutton").hide();

			}

			// Before a property can be mortgaged or sold, all the properties of its color-group must unimproved.
			if (!allGroupUninproved) {
				document.getElementById("mortgagebutton").title = "Before a property can be mortgaged, all the properties of its color-group must unimproved.";
				document.getElementById("mortgagebutton").disabled = true;
			}

		} else {
			$("#buyhousebutton").hide();
			$("#sellhousebutton").hide();
		}
	}
}

function chanceCommunityChest() {
	var p = player[turn];

	// Community Chest
	if (p.position === 2 || p.position === 17 || p.position === 33) {
		if (typeof window.sfx === "function") window.sfx("card");
		var communityChestIndex = communityChestCards.deck[communityChestCards.index];

		// Remove the get out of jail free card from the deck.
		if (communityChestIndex === 0) {
			communityChestCards.deck.splice(communityChestCards.index, 1);
		}

		popup("<img src='images/Monopoly-base-images/community_chest_icon.png' style='height: 50px; width: 53px; float: left; margin: 8px 8px 8px 0px;' /><div style='font-weight: bold; font-size: 16px; '>Community Chest:</div><div style='text-align: justify;'>" + communityChestCards[communityChestIndex].text + "</div>", function() {
			communityChestAction(communityChestIndex);
		});

		communityChestCards.index++;

		if (communityChestCards.index >= communityChestCards.deck.length) {
			communityChestCards.index = 0;
		}

	// Chance
	} else if (p.position === 7 || p.position === 22 || p.position === 36) {
		if (typeof window.sfx === "function") window.sfx("card");
		var chanceIndex = chanceCards.deck[chanceCards.index];

		// Remove the get out of jail free card from the deck.
		if (chanceIndex === 0) {
			chanceCards.deck.splice(chanceCards.index, 1);
		}

		popup("<img src='images/Monopoly-base-images/chance_icon.png' style='height: 50px; width: 26px; float: left; margin: 8px 8px 8px 0px;' /><div style='font-weight: bold; font-size: 16px; '>Chance:</div><div style='text-align: justify;'>" + chanceCards[chanceIndex].text + "</div>", function() {
			chanceAction(chanceIndex);
		});

		chanceCards.index++;

		if (chanceCards.index >= chanceCards.deck.length) {
			chanceCards.index = 0;
		}
	} else {
		if (!p.human) {
			p.AI.alertList = "";

			if (!p.AI.onLand()) {
				game.next();
			}
		}
	}
}

function chanceAction(chanceIndex) {
	var p = player[turn]; // This is needed for reference in action() method.

	// $('#popupbackground').hide();
	// $('#popupwrap').hide();
	chanceCards[chanceIndex].action(p);

	updateMoney();

	if (chanceIndex !== 15 && !p.human) {
		p.AI.alertList = "";
		game.next();
	}
}

function communityChestAction(communityChestIndex) {
	var p = player[turn]; // This is needed for reference in action() method.

	// $('#popupbackground').hide();
	// $('#popupwrap').hide();
	communityChestCards[communityChestIndex].action(p);

	updateMoney();

	if (communityChestIndex !== 15 && !p.human) {
		p.AI.alertList = "";
		game.next();
	}
}

function addamount(amount, cause) {
	var p = player[turn];

	p.money += amount;

	addAlert(p.name + " received $" + amount + " from " + cause + ".", "money");
}

function subtractamount(amount, cause) {
	var p = player[turn];

	p.pay(amount, 0);

	addAlert(p.name + " lost $" + amount + " from " + cause + ".", "money");
}

function gotojail() {
	var p = player[turn];
	addAlert(p.name + " was sent directly to jail.", "jail");
	document.getElementById("landed").innerHTML = "You are in jail.";

	p.jail = true;
	doublecount = 0;

	document.getElementById("nextbutton").value = "End turn";
	document.getElementById("nextbutton").title = "End turn and advance to the next player.";

	if (p.human) {
		document.getElementById("nextbutton").focus();
	}

	updatePosition();
	updateOwned();

	if (!p.human) {
		aiShow(game.next);
		p.AI.alertList = "";
	}
}

function gobackthreespaces() {
	var p = player[turn];

	p.position -= 3;

	land();
}

function payeachplayer(amount, cause) {
	var p = player[turn];
	var total = 0;

	for (var i = 1; i <= pcount; i++) {
		if (i != turn) {
			player[i].money += amount;
			total += amount;
			creditor = p.money >= 0 ? i : creditor;

			p.pay(amount, creditor);
		}
	}

	addAlert(p.name + " lost $" + total + " from " + cause + ".", "money");
}

function collectfromeachplayer(amount, cause) {
	var p = player[turn];
	var total = 0;

	for (var i = 1; i <= pcount; i++) {
		if (i != turn) {
			money = player[i].money;
			if (money < amount) {
				p.money += money;
				total += money;
				player[i].money = 0;
			} else {
				player[i].pay(amount, turn);
				p.money += amount;
				total += amount;
			}
		}
	}

	addAlert(p.name + " received $" + total + " from " + cause + ".", "money");
}

function advance(destination, pass) {
	var p = player[turn];

	if (typeof pass === "number") {
		if (p.position < pass) {
			p.position = pass;
		} else {
			p.position = pass;
			p.money += GO_SALARY;
			addAlert(p.name + " collected a $" + GO_SALARY + " salary for passing GO.", "money");
		}
	}
	if (p.position < destination) {
		p.position = destination;
	} else if (destination === 0 && goLandSalary() !== GO_SALARY) {
		// "Advance to GO": stopping on GO pays the landing salary
		p.position = 0;
		p.money += goLandSalary();
		addAlert(p.name + " collected a $" + goLandSalary() + " salary for landing on GO.", "money");
	} else {
		p.position = destination;
		p.money += GO_SALARY;
		addAlert(p.name + " collected a $" + GO_SALARY + " salary for passing GO.", "money");
	}

	land();
}

function advanceToNearestUtility() {
	var p = player[turn];

	if (p.position < 12) {
		p.position = 12;
	} else if (p.position >= 12 && p.position < 28) {
		p.position = 28;
	} else if (p.position >= 28) {
		p.position = 12;
		p.money += GO_SALARY;
		addAlert(p.name + " collected a $" + GO_SALARY + " salary for passing GO.", "money");
	}

	land(true);
}

function advanceToNearestRailroad() {
	var p = player[turn];

	updatePosition();

	if (p.position < 15) {
		p.position = 15;
	} else if (p.position >= 15 && p.position < 25) {
		p.position = 25;
	} else if (p.position >= 35) {
		p.position = 5;
		p.money += GO_SALARY;
		addAlert(p.name + " collected a $" + GO_SALARY + " salary for passing GO.", "money");
	}

	land(true);
}

function streetrepairs(houseprice, hotelprice) {
	var cost = 0;
	for (var i = 0; i < 40; i++) {
		var s = square[i];
		if (s.owner == turn) {
			if (s.hotel == 1)
				cost += hotelprice;
			else
				cost += s.house * houseprice;
		}
	}

	var p = player[turn];

	if (cost > 0) {
		p.pay(cost, 0);

		// If function was called by Community Chest.
		if (houseprice === 40) {
			addAlert(p.name + " lost $" + cost + " to Community Chest.", "money");
		} else {
			addAlert(p.name + " lost $" + cost + " to Chance.", "money");
		}
	}

}

function payfifty() {
	var p = player[turn];

	document.getElementById("jail").style.border = '1px solid black';
	document.getElementById("cell11").style.border = '2px solid ' + p.color;

	$("#landed").hide();
	doublecount = 0;

	p.jail = false;
	p.jailroll = 0;
	p.position = 10;
	p.pay(50, 0);

	addAlert(p.name + " paid the $50 fine to get out of jail.", "jail");
	updateMoney();
	updatePosition();
}

function useJailCard() {
	var p = player[turn];

	document.getElementById("jail").style.border = '1px solid black';
	document.getElementById("cell11").style.border = '2px solid ' + p.color;

	$("#landed").hide();
	p.jail = false;
	p.jailroll = 0;

	p.position = 10;

	doublecount = 0;

	if (p.communityChestJailCard) {
		p.communityChestJailCard = false;

		// Insert the get out of jail free card back into the community chest deck.
		communityChestCards.deck.splice(communityChestCards.index, 0, 0);

		communityChestCards.index++;

		if (communityChestCards.index >= communityChestCards.deck.length) {
			communityChestCards.index = 0;
		}
	} else if (p.chanceJailCard) {
		p.chanceJailCard = false;

		// Insert the get out of jail free card back into the chance deck.
		chanceCards.deck.splice(chanceCards.index, 0, 0);

		chanceCards.index++;

		if (chanceCards.index >= chanceCards.deck.length) {
			chanceCards.index = 0;
		}
	}

	addAlert(p.name + " used a \"Get Out of Jail Free\" card.", "jail");
	updateOwned();
	updatePosition();
}

function buyHouse(index) {
	var sq = square[index];
	var p = player[sq.owner];
	var houseSum = 0;
	var hotelSum = 0;

	if (p.money - sq.houseprice < 0) {
		if (sq.house == 4) {
			return false;
		} else {
			return false;
		}

	} else {
		for (var i = 0; i < 40; i++) {
			if (square[i].hotel === 1) {
				hotelSum++;
			} else {
				houseSum += square[i].house;
			}
		}

		if (sq.house < 4) {
			if (houseSum >= 32) {
				return false;

			} else {
				sq.house++;
				addAlert(p.name + " placed a house on " + sq.name + ".", "build");
			}

		} else {
			if (hotelSum >= 12) {
				return;

			} else {
				sq.house = 5;
				sq.hotel = 1;
				addAlert(p.name + " placed a hotel on " + sq.name + ".", "build");
			}
		}

		p.pay(sq.houseprice, 0);

		updateOwned();
		updateMoney();
	}
}

function sellHouse(index) {
	sq = square[index];
	p = player[sq.owner];

	if (sq.hotel === 1) {
		sq.hotel = 0;
		sq.house = 4;
		addAlert(p.name + " sold the hotel on " + sq.name + ".", "build");
	} else {
		sq.house--;
		addAlert(p.name + " sold a house on " + sq.name + ".", "build");
	}

	p.money += sq.houseprice * 0.5;
	updateOwned();
	updateMoney();
}

function sellProperty(index) {
	var sq = square[index];
	var p = player[sq.owner];
	p.money += sq.price * 0.5;
	sq.owner = 0;
	sq.mortgage = false;
	addAlert(p.name + " sold " + sq.name + " to the bank for $" + (sq.price * 0.5) + ".", "money");
	updateOwned();
	updateMoney();
}

function showStats() {
	var HTML, sq, p;
	var mortgagetext,
	housetext;
	var write;
	HTML = "<table align='center'><tr>";

	for (var x = 1; x <= pcount; x++) {
		write = false;
		p = player[x];
		if (x == 5) {
			HTML += "</tr><tr>";
		}
		HTML += "<td class='statscell' id='statscell" + x + "' style='border: 2px solid " + p.color + "' ><div class='statsplayername'>" + p.name + "</div>";

		for (var i = 0; i < 40; i++) {
			sq = square[i];

			if (sq.owner == x) {
				mortgagetext = "",
				housetext = "";

				if (sq.mortgage) {
					mortgagetext = "title='Mortgaged' style='color: grey;'";
				}

				if (!write) {
					write = true;
					HTML += "<table>";
				}

				if (sq.house == 5) {
					housetext += "<span style='float: right; font-weight: bold;'>1&nbsp;x&nbsp;<img src='images/Monopoly-base-images/hotel.png' alt='' title='Hotel' class='hotel' style='float: none;' /></span>";
				} else if (sq.house > 0 && sq.house < 5) {
					housetext += "<span style='float: right; font-weight: bold;'>" + sq.house + "&nbsp;x&nbsp;<img src='images/Monopoly-base-images/house.png' alt='' title='House' class='house' style='float: none;' /></span>";
				}

				HTML += "<tr><td class='statscellcolor' style='background: " + sq.color + ";";

				if (sq.groupNumber == 1 || sq.groupNumber == 2) {
					HTML += " border: 1px solid grey;";
				}

				HTML += "' onmouseover='showdeed(" + i + ");' onmouseout='hidedeed();'></td><td class='statscellname' " + mortgagetext + ">" + sq.name + housetext + "</td></tr>";
			}
		}

		if (p.communityChestJailCard) {
			if (!write) {
				write = true;
				HTML += "<table>";
			}
			HTML += "<tr><td class='statscellcolor'></td><td class='statscellname'>Get Out of Jail Free Card</td></tr>";

		}
		if (p.chanceJailCard) {
			if (!write) {
				write = true;
				HTML += "<table>";
			}
			HTML += "<tr><td class='statscellcolor'></td><td class='statscellname'>Get Out of Jail Free Card</td></tr>";

		}

		if (!write) {
			HTML += p.name + " doesn't have any properties.";
		} else {
			HTML += "</table>";
		}

		HTML += "</td>";
	}
	HTML += "</tr></table><div id='titledeed'></div>";

	document.getElementById("statstext").innerHTML = HTML;
	// Show using animation.
	$("#statsbackground").fadeIn(400, function() {
		$("#statswrap").show();
	});
}

function showdeed(property) {
	var sq = square[property];
	var $deed = $("#deed");
	if (!sq || !(sq.groupNumber >= 1)) {
		return;
	}
	$deed.show();

	var owner = sq.owner > 0 ? player[sq.owner] : null;
	var isProperty = sq.groupNumber >= 3;

	// Header: colour, brand logo (or a plain icon for stations / utilities), name, category.
	document.getElementById("deed-head").style.backgroundColor = sq.color || "#9ca3af";
	document.getElementById("deed-kind").textContent = isProperty ? "TITLE DEED" : (sq.groupNumber == 1 ? "STATION" : "UTILITY");
	document.getElementById("deed-name").textContent = sq.name;
	document.getElementById("deed-category").textContent = sq.category ? sq.category.en + " \u00b7 " + sq.category.hy : "";
	var logoBox = document.getElementById("deed-logo");
	var logoImg = document.getElementById("deed-logo-img");
	if (sq.logo) {
		var logoUrl = "images/card-logos/" + sq.logo + ".png";
		if (logoImg.getAttribute("src") !== logoUrl) {
			// do not show the previous company's logo while the new one is still being fetched
			logoImg.style.visibility = "hidden";
			logoImg.addEventListener("load", function showLogo() { logoImg.style.visibility = ""; logoImg.removeEventListener("load", showLogo); });
			logoImg.src = logoUrl;
		}
		logoBox.style.display = "flex";
	} else {
		logoBox.style.display = "none";
	}

	// Owner and price.
	var ownerEl = document.getElementById("deed-owner");
	ownerEl.innerHTML = "";
	if (owner) {
		var dot = document.createElement("i");
		dot.style.background = owner.color;
		ownerEl.appendChild(dot);
		ownerEl.appendChild(document.createTextNode("Owned by " + owner.name));
	} else {
		ownerEl.textContent = "Unowned";
	}
	document.getElementById("deed-price").textContent = "$" + sq.price;

	// Rent rows; the one that applies now (if somebody owns it) is lit.
	var rows = [];
	var lit = -1;
	var ownedInGroup = 0;
	if (owner) {
		for (var g = 0; g < sq.group.length; g++) {
			if (square[sq.group[g]].owner === sq.owner) {
				ownedInGroup++;
			}
		}
	}
	if (isProperty) {
		rows = [["Rent", "$" + sq.baserent], ["1 house", "$" + sq.rent1], ["2 houses", "$" + sq.rent2], ["3 houses", "$" + sq.rent3], ["4 houses", "$" + sq.rent4], ["Hotel", "$" + sq.rent5]];
		if (owner) {
			lit = sq.hotel ? 5 : sq.house;
		}
		// the owner of the whole colour set collects double the plain rent from an unbuilt property: show what is really paid
		if (owner && ownedInGroup === sq.group.length && !sq.house && !sq.hotel) {
			rows[0] = ["Rent \u00b7 full set \u00d72", "$" + (sq.baserent * 2)];
		}
	} else if (sq.groupNumber == 1) {
		rows = [["1 station", "$25"], ["2 stations", "$50"], ["3 stations", "$100"], ["4 stations", "$200"]];
		if (owner) {
			lit = ownedInGroup - 1;
		}
	} else {
		rows = [["1 utility", "4 \u00d7 dice"], ["2 utilities", "10 \u00d7 dice"]];
		if (owner) {
			lit = ownedInGroup - 1;
		}
	}
	var rowsHTML = "";
	for (var r = 0; r < rows.length; r++) {
		rowsHTML += "<div class='deed-row" + (r === lit ? " deed-lit" : "") + "'><span>" + rows[r][0] + "</span><b>" + rows[r][1] + "</b></div>";
	}
	document.getElementById("deed-rows").innerHTML = rowsHTML;

	// Footer: house cost (properties) and mortgage value.
	document.getElementById("deed-foot-left").textContent = isProperty ? "House $" + sq.houseprice + " each" : (sq.groupNumber == 1 ? "No houses" : "Rent follows the dice");
	document.getElementById("deed-foot-right").textContent = sq.mortgage ? "Unmortgage $" + Math.round(sq.price * 0.55) : "Mortgage $" + (sq.price / 2);
	document.getElementById("deed-banner").style.display = sq.mortgage ? "block" : "none";
	$deed.toggleClass("deed-mortgaged", !!sq.mortgage);
}

function hidedeed() {
	$("#deed").hide();
}

// Board animation for a new owner: the square breathes in the owner's colour; if that completed the colour set
// (or both stations / utilities) the whole set does a wave in board order. (src/fx.js draws it)
function fxAfterBuy(i) {
	if (!window.fxBought) { return; }
	var sq = square[i];
	if (!sq || sq.owner <= 0) { return; }
	var set = null;
	if (sq.group && sq.group.length >= 2) {
		var all = true;
		for (var g = 0; g < sq.group.length; g++) { if (square[sq.group[g]].owner !== sq.owner) { all = false; } }
		if (all) { set = sq.group.slice().sort(function(x, y) { return x - y; }); }
	}
	window.fxBought(i, player[sq.owner].color, set);
}

function buy() {
	var p = player[turn];
	var property = square[p.position];
	var cost = property.price;

	if (p.money >= cost) {
		p.pay(cost, 0);

		property.owner = turn;
		updateMoney();
		addAlert(p.name + " bought " + property.name + " for " + property.pricetext + ".", "buy");
		fxAfterBuy(p.position);

		updateOwned();

		$("#landed").hide();

	} else {
		popup("<p>" + p.name + ", you need $" + (property.price - p.money) + " more to buy " + property.name + ".</p>");
	}
}

function mortgage(index) {
	var sq = square[index];
	var p = player[sq.owner];

	if (sq.house > 0 || sq.hotel > 0 || sq.mortgage) {
		return false;
	}

	var mortgagePrice = Math.round(sq.price * 0.5);
	var unmortgagePrice = Math.round(sq.price * 0.55);

	sq.mortgage = true;
	p.money += mortgagePrice;

	document.getElementById("mortgagebutton").value = "Unmortgage for $" + unmortgagePrice;
	document.getElementById("mortgagebutton").title = "Unmortgage " + sq.name + " for $" + unmortgagePrice + ".";

	addAlert(p.name + " mortgaged " + sq.name + " for $" + mortgagePrice + ".", "mortgage");
	updateOwned();
	updateMoney();

	return true;
}

function unmortgage(index) {
	var sq = square[index];
	var p = player[sq.owner];
	var unmortgagePrice = Math.round(sq.price * 0.55);
	var mortgagePrice = Math.round(sq.price * 0.5);

	if (unmortgagePrice > p.money || !sq.mortgage) {
		return false;
	}

	p.pay(unmortgagePrice, 0);
	sq.mortgage = false;
	document.getElementById("mortgagebutton").value = "Mortgage for $" + mortgagePrice;
	document.getElementById("mortgagebutton").title = "Mortgage " + sq.name + " for $" + mortgagePrice + ".";

	addAlert(p.name + " unmortgaged " + sq.name + " for $" + unmortgagePrice + ".", "mortgage");
	updateOwned();
	return true;
}


function land(increasedRent) {
	increasedRent = !!increasedRent; // Cast increasedRent to a boolean value. It is used for the ADVANCE TO THE NEAREST RAILROAD/UTILITY Chance cards.

	var p = player[turn];
	var s = square[p.position];

	var die1 = game.getDie(1);
	var die2 = game.getDie(2);

	$("#landed").show();
	document.getElementById("landed").innerHTML = "You landed on " + s.name + ".";
	s.landcount++;
	addAlert(p.name + " landed on " + s.name + ".");

	// Allow player to buy the property on which he landed.
	if (s.price !== 0 && s.owner === 0) {

		if (!p.human) {

			if (p.AI.buyProperty(p.position)) {
				buy();
			}
		} else {
			document.getElementById("landed").innerHTML = "<div>You landed on <a href='javascript:void(0);' onmouseover='showdeed(" + p.position + ");' onmouseout='hidedeed();' class='statscellcolor'>" + s.name + "</a>.<input type='button' id='buybutton' onclick='buy();' value='Buy ($" + s.price + ")' title='Buy " + s.name + " for " + s.pricetext + ".'/></div>";
		}


		game.addPropertyToAuctionQueue(p.position);
	}

	// Collect rent
	if (s.owner !== 0 && s.owner != turn && !s.mortgage) {
		var groupowned = true;
		var rent;

		// Railroads
		if (p.position == 5 || p.position == 15 || p.position == 25 || p.position == 35) {
			if (increasedRent) {
				rent = 25;
			} else {
				rent = 12.5;
			}

			if (s.owner == square[5].owner) {
				rent *= 2;
			}
			if (s.owner == square[15].owner) {
				rent *= 2;
			}
			if (s.owner == square[25].owner) {
				rent *= 2;
			}
			if (s.owner == square[35].owner) {
				rent *= 2;
			}

		} else if (s.groupNumber === 2 && p.position === 12) {
			if (increasedRent || square[28].owner == s.owner) {
				rent = (die1 + die2) * 10;
			} else {
				rent = (die1 + die2) * 4;
			}

		} else if (s.groupNumber === 2 && p.position === 28) {
			if (increasedRent || square[12].owner == s.owner) {
				rent = (die1 + die2) * 10;
			} else {
				rent = (die1 + die2) * 4;
			}

		} else {

			for (var i = 0; i < 40; i++) {
				sq = square[i];
				if (sq.groupNumber == s.groupNumber && sq.owner != s.owner) {
					groupowned = false;
				}
			}

			if (!groupowned) {
				rent = s.baserent;
			} else {
				if (s.house === 0) {
					rent = s.baserent * 2;
				} else {
					rent = s["rent" + s.house];
				}
			}
		}

		addAlert(p.name + " paid $" + rent + " rent to " + player[s.owner].name + ".", "rent");
		p.pay(rent, s.owner);
		player[s.owner].money += rent;

		document.getElementById("landed").innerHTML = "You landed on " + s.name + ". " + player[s.owner].name + " collected $" + rent + " rent.";
	} else if (s.owner > 0 && s.owner != turn && s.mortgage) {
		document.getElementById("landed").innerHTML = "You landed on " + s.name + ". Property is mortgaged; no rent was collected.";
	}

	// City Tax
	if (p.position === 4) {
		citytax();
	}

	// Go to jail. Go directly to Jail. Do not pass GO. Do not collect $" + GO_SALARY + ".
	if (p.position === 30) {
		updateMoney();
		updatePosition();

		if (p.human) {
			popup("<div>Go to jail. Go directly to Jail. Do not pass GO. Do not collect $" + GO_SALARY + ".</div>", gotojail);
		} else {
			gotojail();
		}

		return;
	}

	// Luxury Tax
	if (p.position === 38) {
		luxurytax();
	}

	updateMoney();
	updatePosition();
	updateOwned();

	if (!p.human) {
		aiShow(chanceCommunityChest);
		p.AI.alertList = "";
	} else {
		chanceCommunityChest();
	}
}

function roll() {
	var p = player[turn];

	$("#option").hide();
	$("#buy").show();
	$("#manage").hide();

	if (p.human) {
		document.getElementById("nextbutton").focus();
	}
	document.getElementById("nextbutton").value = "End turn";
	document.getElementById("nextbutton").title = "End turn and advance to the next player.";

	game.rollDice();

	// Optional 3D dice animation (src/components/Dice3D.jsx). The dice are thrown
	// first and the roll is applied once they have landed. If the hook is missing
	// or fails, the roll is applied immediately, as in the original game.
	if (typeof window.animateDice === "function") {
		var rollButton = document.getElementById("nextbutton");
		var applied = false;
		var applyOnce = function() {
			if (applied) {
				return;
			}
			applied = true;
			rollButton.disabled = false;
			applyRoll();
		};

		rollButton.disabled = true;
		rollButton.value = "Rolling...";

		try {
			window.animateDice(game.getDie(1), game.getDie(2)).then(applyOnce, applyOnce);
		} catch (e) {
			applyOnce();
		}
		return;
	}

	applyRoll();
}

// Everything that follows a roll: doubles, jail, moving the token, landing.
function applyRoll() {
	var p = player[turn];

	document.getElementById("nextbutton").value = "End turn";
	document.getElementById("nextbutton").title = "End turn and advance to the next player.";

	var die1 = game.getDie(1);
	var die2 = game.getDie(2);

	doublecount++;

	if (die1 == die2) {
		addAlert(p.name + " rolled " + (die1 + die2) + " - doubles.");
	} else {
		addAlert(p.name + " rolled " + (die1 + die2) + ".");
	}

	if (die1 == die2 && !p.jail) {
		updateDice(die1, die2);

		if (doublecount < 3) {
			document.getElementById("nextbutton").value = "Roll again";
			document.getElementById("nextbutton").title = "You threw doubles. Roll again.";

		// If player rolls doubles three times in a row, send him to jail
		} else if (doublecount === 3) {
			p.jail = true;
			doublecount = 0;
			addAlert(p.name + " rolled doubles three times in a row.", "jail");
			updateMoney();


			if (p.human) {
				popup("You rolled doubles three times in a row. Go to jail.", gotojail);
			} else {
				gotojail();
			}

			return;
		}
	} else {
		document.getElementById("nextbutton").value = "End turn";
		document.getElementById("nextbutton").title = "End turn and advance to the next player.";
		doublecount = 0;
	}

	updatePosition();
	updateMoney();
	updateOwned();

	if (p.jail === true) {
		p.jailroll++;

		updateDice(die1, die2);
		if (die1 == die2) {
			document.getElementById("jail").style.border = "1px solid black";
			document.getElementById("cell11").style.border = "2px solid " + p.color;
			$("#landed").hide();

			p.jail = false;
			p.jailroll = 0;
			p.position = 10 + die1 + die2;
			doublecount = 0;

			addAlert(p.name + " rolled doubles to get out of jail.", "jail");

			land();
		} else {
			if (p.jailroll === 3) {

				if (p.human) {
					popup("<p>You must pay the $50 fine.</p>", function() {
						payfifty();
						player[turn].position=10 + die1 + die2;
						land();
					});
				} else {
					payfifty();
					p.position = 10 + die1 + die2;
					land();
				}
			} else {
				$("#landed").show();
				document.getElementById("landed").innerHTML = "You are in jail.";

				if (!p.human) {
					aiShow(game.next);
					p.AI.alertList = "";
				}
			}
		}


	} else {
		updateDice(die1, die2);

		// Move player
		p.position += die1 + die2;

		// Collect the GO salary as you pass GO
		if (p.position >= 40) {
			p.position -= 40;
			if (p.position === 0 && goLandSalary() !== GO_SALARY) {
				// stopping exactly on GO pays more than passing it
				p.money += goLandSalary();
				addAlert(p.name + " collected a $" + goLandSalary() + " salary for landing on GO.", "money");
			} else {
				p.money += GO_SALARY;
				addAlert(p.name + " collected a $" + GO_SALARY + " salary for passing GO.", "money");
			}
		}

		land();
	}
}

function play() {
	if (game.auction()) {
		return;
	}

	// Hook: the state between two turns is complete and consistent, so this is
	// where the app saves a checkpoint (see src/session.js).
	if (typeof window.onTurnStart === "function") window.onTurnStart();

	turn++;
	if (turn > pcount) {
		turn -= pcount;
	}

	var p = player[turn];
	game.resetDice();

	document.getElementById("pname").innerHTML = p.name;

	addAlert("It is " + p.name + "'s turn.");

	// Check for bankruptcy.
	p.pay(0, p.creditor);

	$("#landed, #option, #manage").hide();
	$("#board, #control, #moneybar, #viewstats, #buy").show();

	doublecount = 0;
	if (p.human) {
		document.getElementById("nextbutton").focus();
	}
	document.getElementById("nextbutton").value = "Roll Dice";
	document.getElementById("nextbutton").title = "Roll the dice and move your token accordingly.";

	$("#die0").hide();
	$("#die1").hide();

	if (p.jail) {
		$("#landed").show();
		document.getElementById("landed").innerHTML = "You are in jail.<input type='button' id='payfiftybutton' title='Pay $50 fine to get out of jail immediately.' value='Pay $50 fine' onclick='payfifty();' />";

		if (p.communityChestJailCard || p.chanceJailCard) {
			document.getElementById("landed").innerHTML += "<input type='button' id='gojfbutton' title='Use &quot;Get Out of Jail Free&quot; card.' onclick='useJailCard();' value='Use Card' />";
		}

		document.getElementById("nextbutton").title = "Roll the dice. If you throw doubles, you will get out of jail.";

		if (p.jailroll === 0)
			addAlert("This is " + p.name + "'s first turn in jail.", "jail");
		else if (p.jailroll === 1)
			addAlert("This is " + p.name + "'s second turn in jail.", "jail");
		else if (p.jailroll === 2) {
			document.getElementById("landed").innerHTML += "<div>NOTE: If you do not throw doubles after this roll, you <i>must</i> pay the $50 fine.</div>";
			addAlert("This is " + p.name + "'s third turn in jail.", "jail");
		}

		if (!p.human && p.AI.postBail()) {
			if (p.communityChestJailCard || p.chanceJailCard) {
				useJailCard();
			} else {
				payfifty();
			}
		}
	}

	updateMoney();
	updatePosition();
	updateOwned();

	$(".money-bar-arrow").hide();
	$("#p" + turn + "arrow").show();

	if (!p.human) {
		if (!p.AI.beforeTurn()) {
			game.next();
		}
	}
}

// Rule set 2 (new games): house and hotel rents halved (+10% on Mineral Water and Dairy Products), cheaper houses in
// the cheap categories, and $300 for stopping exactly on GO. An old online game sets window.GAME_RULES = 1 and keeps
// the rents and house prices it was played with. Local games always use the newest rules.
var HOUSE_PRICE_V2 = {3: 25, 4: 50, 5: 75, 6: 100, 7: 125, 8: 150, 9: 175, 10: 200};
function applyRules() {
	var v2 = (typeof window.GAME_RULES === "number" ? window.GAME_RULES : 2) >= 2;
	for (var i = 0; i < 40; i++) {
		var sq = square[i];
		if (!sq.groupNumber || sq.groupNumber < 3) { continue; }
		if (!sq.original) { sq.original = {rents: [sq.rent1, sq.rent2, sq.rent3, sq.rent4, sq.rent5], house: sq.houseprice}; }
		sq.houseprice = v2 ? HOUSE_PRICE_V2[sq.groupNumber] : sq.original.house;
		var cheap = sq.groupNumber <= 4; // Mineral Water, Dairy Products: +10%, rounded to $1 (the others to $5)
		var scale = cheap ? 0.55 : 0.5;
		var prev = sq.baserent;
		for (var h = 1; h <= 5; h++) {
			var r = sq.original.rents[h - 1];
			if (v2) { r = Math.max(cheap ? Math.round(r * scale) : Math.round(r * scale / 5) * 5, prev + 1); }
			sq["rent" + h] = r;
			prev = r;
		}
	}
}

function setup() {
	pcount = parseInt(document.getElementById("playernumber").value, 10);
	game.setStartPlayers(pcount);

	applyRules();

	var playerArray = new Array(pcount);
	var p;

	playerArray.randomize();

	for (var i = 1; i <= pcount; i++) {
		p = player[playerArray[i - 1]];


		p.color = playerColor(document.getElementById("player" + i + "color").value);

		if (document.getElementById("player" + i + "ai").value === "0") {
			p.name = document.getElementById("player" + i + "name").value;
			p.human = true;
		} else if (document.getElementById("player" + i + "ai").value === "1") {
			p.human = false;
			p.AI = new AITest(p);
		}
	}

	$("#board, #moneybar").show();
	$("#setup").hide();

	if (pcount === 2) {
		document.getElementById("stats").style.width = "454px";
	} else if (pcount === 3) {
		document.getElementById("stats").style.width = "686px";
	}

	document.getElementById("stats").style.top = "0px";
	document.getElementById("stats").style.left = "0px";

	play();
}

// function togglecheck(elementid) {
	// element = document.getElementById(elementid);

	// if (window.event.srcElement.id == elementid)
		// return;

	// if (element.checked) {
		// element.checked = false;
	// } else {
		// element.checked = true;
	// }
// }

function getCheckedProperty() {
	for (var i = 0; i < 42; i++) {
		if (document.getElementById("propertycheckbox" + i) && document.getElementById("propertycheckbox" + i).checked) {
			return i;
		}
	}
	return -1; // No property is checked.
}

// function propertycell_onclick(element, num) {
	// togglecheck("propertycheckbox" + num);
	// if (document.getElementById("propertycheckbox" + num).checked) {

		// // Uncheck all other boxes.
		// for (var i = 0; i < 40; i++) {
			// if (i !== num && document.getElementById("propertycheckbox" + i)) {
				// document.getElementById("propertycheckbox" + i).checked = false;
			// }
		// }
	// }

	// updateOption();
// }

function playernumber_onchange() {
	pcount = parseInt(document.getElementById("playernumber").value, 10);

	$(".player-input").hide();

	for (var i = 1; i <= pcount; i++) {
		$("#player" + i + "input").show();
	}
}

function menuitem_onmouseover(element) {
	element.className = "menuitem menuitem_hover";
	return;
}

function menuitem_onmouseout(element) {
	element.className = "menuitem";
	return;
}

window.onload = function() {
	game = new Game();

	// Fetch every brand logo once in the background, so a title deed never waits for its picture.
	setTimeout(function() {
		for (var i = 0; i < 40; i++) {
			if (square[i] && square[i].logo) {
				new Image().src = "images/card-logos/" + square[i].logo + ".png";
				new Image().src = "images/card-logos/large/" + square[i].logo + ".png";
			}
		}
	}, 300);

	for (var i = 0; i <= 8; i++) {
		player[i] = new Player("", "");
		player[i].index = i;
	}

	var groupPropertyArray = [];
	var groupNumber;

	for (var i = 0; i < 40; i++) {
		groupNumber = square[i].groupNumber;

		if (groupNumber > 0) {
			if (!groupPropertyArray[groupNumber]) {
				groupPropertyArray[groupNumber] = [];
			}

			groupPropertyArray[groupNumber].push(i);
		}
	}

	for (var i = 0; i < 40; i++) {
		groupNumber = square[i].groupNumber;

		if (groupNumber > 0) {
			square[i].group = groupPropertyArray[groupNumber];
		}

		square[i].index = i;
	}

	AITest.count = 0;

	player[1].human = true;
	player[0].name = "the bank";

	communityChestCards.index = 0;
	chanceCards.index = 0;

	communityChestCards.deck = [];
	chanceCards.deck = [];

	for (var i = 0; i < 16; i++) {
		chanceCards.deck[i] = i;
		communityChestCards.deck[i] = i;
	}

	// Shuffle Chance and Community Chest decks.
	chanceCards.deck.sort(function() {return gameRandom() - 0.5;});
	communityChestCards.deck.sort(function() {return gameRandom() - 0.5;});

	$("#playernumber").on("change", playernumber_onchange);
	playernumber_onchange();

	$("#nextbutton").click(game.next);
	$("#noscript").hide();
	$("#setup, #noF5").show();

	var enlargeWrap = document.body.appendChild(document.createElement("div"));

	enlargeWrap.id = "enlarge-wrap";

	var HTML = "";
	for (var i = 0; i < 40; i++) {
		HTML += "<div id='enlarge" + i + "' class='enlarge'>";
		HTML += "<div id='enlarge" + i + "color' class='enlarge-color'></div><br /><div id='enlarge" + i + "name' class='enlarge-name'></div>";
		HTML += "<br /><div id='enlarge" + i + "price' class='enlarge-price'></div>";
		HTML += "<br /><div id='enlarge" + i + "token' class='enlarge-token'></div></div>";
	}

	enlargeWrap.innerHTML = HTML;

	var currentCell;
	var currentCellAnchor;
	var currentCellPositionHolder;
	var currentCellName;
	var currentCellOwner;

	for (var i = 0; i < 40; i++) {
		s = square[i];

		currentCell = document.getElementById("cell" + i);

		currentCellAnchor = currentCell.appendChild(document.createElement("div"));
		currentCellAnchor.id = "cell" + i + "anchor";
		currentCellAnchor.className = "cell-anchor";

		currentCellPositionHolder = currentCellAnchor.appendChild(document.createElement("div"));
		currentCellPositionHolder.id = "cell" + i + "positionholder";
		currentCellPositionHolder.className = "cell-position-holder";
		currentCellPositionHolder.enlargeId = "enlarge" + i;

		if (s.logo) {
			var currentCellLogo = currentCellAnchor.appendChild(document.createElement("img"));
			currentCellLogo.className = "cell-logo";
			currentCellLogo.src = "images/card-logos/" + s.logo + ".png";
			currentCellLogo.alt = s.name;
			currentCellLogo.title = s.name;
			currentCellLogo.draggable = false;
		}

		currentCellName = currentCellAnchor.appendChild(document.createElement("div"));
		currentCellName.id = "cell" + i + "name";
		currentCellName.className = "cell-name" + (s.logo ? " has-logo" : "");
		currentCellName.textContent = s.name;

		if (square[i].groupNumber && square[i].groupNumber >= 3) {
			var currentCellColorBar = currentCellAnchor.appendChild(document.createElement("div"));
			currentCellColorBar.id = "cell" + i + "colorbar";
			currentCellColorBar.className = "cell-color-bar";
			currentCellColorBar.style.backgroundColor = s.color;
		}

		if (square[i].groupNumber) {
			currentCellOwner = currentCellAnchor.appendChild(document.createElement("div"));
			currentCellOwner.id = "cell" + i + "owner";
			currentCellOwner.className = "cell-owner";
		}

		document.getElementById("enlarge" + i + "color").style.backgroundColor = s.color;
		document.getElementById("enlarge" + i + "name").textContent = s.name;
		if (s.logo) {
			var enlargeBox = document.getElementById("enlarge" + i);
			enlargeBox.classList.add("has-logo");
			var enlargeLogo = document.createElement("img");
			enlargeLogo.className = "enlarge-logo";
			enlargeLogo.alt = s.name;
			enlargeLogo.src = "images/card-logos/large/" + s.logo + ".png";
			enlargeBox.insertBefore(enlargeLogo, document.getElementById("enlarge" + i + "name").previousSibling);
		}
		document.getElementById("enlarge" + i + "price").textContent = s.pricetext;
	}


	// Add images to enlarges.
	document.getElementById("enlarge0token").innerHTML += '<img src="images/Monopoly-base-images/arrow_icon.png" height="40" width="136" alt="" />';
	document.getElementById("enlarge20price").innerHTML += "<img src='images/Monopoly-base-images/free_parking_icon.png' height='80' width='72' alt='' style='position: relative; top: -20px;' />";
	document.getElementById("enlarge38token").innerHTML += '<img src="images/Monopoly-base-images/tax_icon.png" height="60" width="70" alt="" style="position: relative; top: -20px;" />';

	corrections();

	// Jail corrections
	$("<div>", {id: "jailpositionholder" }).appendTo("#jail");
	$("<span>").text("Jail").appendTo("#jail");

	document.getElementById("jail").enlargeId = "enlarge40";

	document.getElementById("enlarge-wrap").innerHTML += "<div id='enlarge40' class='enlarge'><div id='enlarge40color' class='enlarge-color'></div><br /><div id='enlarge40name' class='enlarge-name'>Jail</div><br /><div id='enlarge40price' class='enlarge-price'><img src='images/Monopoly-base-images/jake_icon.png' height='80' width='80' alt='' style='position: relative; top: -20px;' /></div><br /><div id='enlarge40token' class='enlarge-token'></div></div>";

	document.getElementById("enlarge40name").innerHTML = "Jail";

	// Create event handlers for hovering and draging.

	var drag, dragX, dragY, dragObj, dragTop, dragLeft;

	// Click a square to see its title deed (with the houses / hotel built there now); click it again or anywhere else to close.
	// (Hovering a square no longer shows anything.)
	var pinnedDeed = null;
	$(".cell").on("click", function() {
		var i = parseInt(this.id.slice(4), 10);
		if (pinnedDeed === i) {
			hidedeed();
			pinnedDeed = null;
			return;
		}
		if (!square[i] || !(square[i].groupNumber >= 1)) {
			hidedeed();
			pinnedDeed = null;
			return;
		}
		showdeed(i);
		pinnedDeed = i;
		var deed = document.getElementById("deed");
		var r = this.getBoundingClientRect();
		var place = function() { // the card's height settles once its logo has loaded, so keep it on screen at that point too
			var w = deed.offsetWidth || 280;
			var h = deed.offsetHeight || 340;
			var left = r.right + 12 + w <= window.innerWidth - 8 ? r.right + 12 : Math.max(8, r.left - 12 - w);
			// too tall for a short window: shrink the card so all of it stays on screen
			// (on phones the stylesheet centres and scales the card itself, so leave that alone)
			var fit = 1;
			deed.style.transform = "";
			if (window.getComputedStyle(deed).transform === "none") {
				fit = Math.min(1, (window.innerHeight - 16) / h);
				deed.style.transformOrigin = "top left";
				if (fit < 1) { deed.style.transform = "scale(" + fit + ")"; }
			}
			h = h * fit;
			w = w * fit;
			deed.style.left = left + "px";
			deed.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, r.top + r.height / 2 - h / 2)) + "px";
		};
		place();
		setTimeout(place, 80);
		document.getElementById("deed-logo-img").onload = place;
	});
	$(document).on("click", function(e) {
		if (pinnedDeed !== null && !$(e.target).closest(".cell").length) {
			hidedeed();
			pinnedDeed = null;
		}
	});
	$(document).on("keydown", function(e) {
		if (e.key === "Escape" && pinnedDeed !== null) {
			hidedeed();
			pinnedDeed = null;
		}
	});


	$("body").on("mousemove", function(e) {
		var object;

		if (e.target) {
			object = e.target;
		} else if (window.event && window.event.srcElement) {
			object = window.event.srcElement;
		}


		if (object.classList.contains("propertycellcolor") || object.classList.contains("statscellcolor")) {
			var deedHeight = document.getElementById("deed").offsetHeight || 279;
			if (e.clientY + 20 > window.innerHeight - deedHeight) {
				document.getElementById("deed").style.top = (window.innerHeight - deedHeight) + "px";
			} else {
				document.getElementById("deed").style.top = (e.clientY + 20) + "px";
			}
			document.getElementById("deed").style.left = (e.clientX + 10) + "px";


		} else if (drag) {
			if (e) {
				dragObj.style.left = (dragLeft + e.clientX - dragX) + "px";
				dragObj.style.top = (dragTop + e.clientY - dragY) + "px";

			} else if (window.event) {
				dragObj.style.left = (dragLeft + window.event.clientX - dragX) + "px";
				dragObj.style.top = (dragTop + window.event.clientY - dragY) + "px";
			}
		}
	});


	$("body").on("mouseup", function() {

		drag = false;
	});
	document.getElementById("statsdrag").onmousedown = function(e) {
		dragObj = document.getElementById("stats");
		dragObj.style.position = "relative";

		dragTop = parseInt(dragObj.style.top, 10) || 0;
		dragLeft = parseInt(dragObj.style.left, 10) || 0;

		if (window.event) {
			dragX = window.event.clientX;
			dragY = window.event.clientY;
		} else if (e) {
			dragX = e.clientX;
			dragY = e.clientY;
		}

		drag = true;
	};

	document.getElementById("popupdrag").onmousedown = function(e) {
		dragObj = document.getElementById("popup");
		dragObj.style.position = "relative";

		dragTop = parseInt(dragObj.style.top, 10) || 0;
		dragLeft = parseInt(dragObj.style.left, 10) || 0;

		if (window.event) {
			dragX = window.event.clientX;
			dragY = window.event.clientY;
		} else if (e) {
			dragX = e.clientX;
			dragY = e.clientY;
		}

		drag = true;
	};

	$("#mortgagebutton").click(function() {
		var checkedProperty = getCheckedProperty();
		var s = square[checkedProperty];

		if (s.mortgage) {
			if (player[s.owner].money < Math.round(s.price * 0.55)) {
				popup("<p>You need $" + (Math.round(s.price * 0.55) - player[s.owner].money) + " more to unmortgage " + s.name + ".</p>");

			} else {
				popup("<p>" + player[s.owner].name + ", are you sure you want to unmortgage " + s.name + " for $" + Math.round(s.price * 0.55) + "?</p>", function() {
					unmortgage(checkedProperty);
				}, "Yes/No");
			}
		} else {
			popup("<p>" + player[s.owner].name + ", are you sure you want to mortgage " + s.name + " for $" + Math.round(s.price * 0.5) + "?</p>", function() {
				mortgage(checkedProperty);
			}, "Yes/No");
		}

	});

	$("#buyhousebutton").on("click", function() {
		var checkedProperty = getCheckedProperty();
		var s = square[checkedProperty];
		var p = player[s.owner];
		var houseSum = 0;
		var hotelSum = 0;

		if (p.money < s.houseprice) {
			if (s.house === 4) {
				popup("<p>You need $" + (s.houseprice - player[s.owner].money) + " more to buy a hotel for " + s.name + ".</p>");
				return;
			} else {
				popup("<p>You need $" + (s.houseprice - player[s.owner].money) + " more to buy a house for " + s.name + ".</p>");
				return;
			}
		}

		for (var i = 0; i < 40; i++) {
			if (square[i].hotel === 1) {
				hotelSum++;
			} else {
				houseSum += square[i].house;
			}
		}

		if (s.house < 4 && houseSum >= 32) {
			popup("<p>All 32 houses are owned. You must wait until one becomes available.</p>");
			return;
		} else if (s.house === 4 && hotelSum >= 12) {
			popup("<p>All 12 hotels are owned. You must wait until one becomes available.</p>");
			return;
		}

		buyHouse(checkedProperty);

	});

	$("#sellhousebutton").click(function() { sellHouse(getCheckedProperty()); });
	$("#sellpropertybutton").click(function() {
		var i = getCheckedProperty();
		var s = square[i];
		popup("<p>" + player[s.owner].name + ", sell " + s.name + " to the bank for $" + (s.price * 0.5) + "? The bank gets it back and anybody can buy it again.</p>", function() {
			sellProperty(i);
		}, "Yes/No");
	});

	$("#viewstats").on("click", showStats);
	$("#statsclose, #statsbackground").on("click", function() {
		$("#statswrap").hide();
		$("#statsbackground").fadeOut(400);
	});

	$("#buy-menu-item").click(function() {
		$("#buy").show();
		$("#manage").hide();

		// Scroll alerts to bottom.
		$("#alert").scrollTop($("#alert").prop("scrollHeight"));
	});


	$("#manage-menu-item").click(function() {
		$("#manage").show();
		$("#buy").hide();
	});


	$("#trade-menu-item").click(game.trade);


};
