# Hidden 2048: A Cryptographic Twist on a Classic Puzzle Game 🎮✨

Hidden 2048 is an innovative variant of the classic 2048 puzzle game, underpinned by **Zama's Fully Homomorphic Encryption technology**. In this engaging game, players encounter mysterious encrypted tiles that challenge their reasoning skills, introducing an exciting blend of luck and strategy. The dynamic gameplay keeps players on their toes as they navigate a grid filled with secrets!

## The Challenge 🧩

Traditional puzzle games, while enjoyable, often lack a layer of complexity that engages players over time. Hidden 2048 addresses this by infusing uncertainty into the gameplay. Players are faced with tiles whose values are hidden from view, which raises the stakes and enhances the puzzle-solving experience. As players slide and merge tiles, they must deduce the potential values of the unknown tiles, fostering deeper engagement and strategic thinking.

## How FHE Makes It Possible 🔒

Fully Homomorphic Encryption (FHE), powered by Zama's open-source libraries such as **Concrete** and **TFHE-rs**, allows us to ensure that the values of the tiles remain confidential even while players interact with them. This means that the game can be played without exposing sensitive information, striking an essential balance between fun and privacy. By employing Zama's SDK, Hidden 2048 offers a unique gaming experience where players can enjoy the thrill of gameplay without compromising their data security.

## Core Features 🌟

- **Encrypted Mysterious Tiles:** Experience the thrill of not knowing the value of your tiles, adding an element of surprise.
- **Enhanced Deductive Gameplay:** Players must use strategy and reasoning to guess the values of hidden tiles, making for a more challenging experience.
- **Competitive Leaderboards:** Aim for the top! Players can compete against others to achieve the highest scores, making the game more social.
- **Casual and Engaging:** Perfect for quick gaming sessions or longer strategic play, catering to both casual and competitive players.

## Technologies Used 🛠️

- **Zama FHE SDK:** The backbone of confidential computation in this project
- **Node.js:** For server-side JavaScript execution
- **Hardhat:** Comprehensive Ethereum development framework
- **Solidity:** Language for writing smart contracts
- **HTML/CSS/JavaScript:** For front-end development and gameplay experience

## Project Structure 📂

Here’s a snapshot of the project's directory structure:

```
Hidden2048/
├── contracts/
│   └── 2048_FHE.sol
├── src/
│   ├── index.js
│   └── styles.css
├── test/
│   └── test2048.js
├── hardhat.config.js
└── package.json
```

## Getting Started 🚀

To set up Hidden 2048 on your local machine, please follow these steps:

1. **Download the Project:**
   - Make sure you've downloaded the project files to your local environment using the method of your choice.

2. **Install Dependencies:**
   - Ensure you have **Node.js** installed.
   - Navigate to the project directory in your command line and run:
     ```bash
     npm install
     ```
   - This command will install all required libraries, including the necessary Zama FHE libraries.

## Compiling and Running the Game 🏗️

After successfully installing the dependencies, you can build and run the game using the following commands:

1. **Compile the Smart Contracts:**
   ```bash
   npx hardhat compile
   ```

2. **Run Tests to Ensure Everything Works:**
   ```bash
   npx hardhat test
   ```

3. **Start the Game:**
   - To launch the game in your browser:
   ```bash
   npx hardhat run --network localhost scripts/deploy.js
   ```

4. **Access the Game Interface:**
   - Open your web browser and navigate to `http://localhost:3000` to start playing!

## Code Example: How to Play Hidden 2048 🕹️

Below is a simplified code snippet demonstrating how players can interact with game tiles:

```javascript
function moveTiles(direction) {
    // Logic for tile movement based on user input
    let tiles = getTilesFromGameState();
    tiles.forEach(tile => {
        if (tile.isMoving) {
            // FHE operation to maintain tile confidentiality
            let encryptedValue = encryptTileValue(tile.value);
            updateGameState(tile.position, encryptedValue);
        }
    });
    renderUpdatedTiles();
}
```

In this example, the `moveTiles` function handles player input, updating the game state while ensuring tile values remain encrypted.

## Acknowledgements ❤️

This project owes its innovative capabilities to **Zama**. Their pioneering work in Fully Homomorphic Encryption and robust open-source tools enable the development of confidential blockchain applications. A big thank you to the Zama team for making this exciting blend of gaming and encryption possible!

---

Embark on the journey of Hidden 2048, where every game is a new challenge filled with mystery and strategy. Unleash your puzzle-solving skills while keeping your data secure with the power of **Zama's Fully Homomorphic Encryption**. Happy gaming! 🎉
